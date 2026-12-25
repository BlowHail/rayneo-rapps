import {
  audioCapture,
  files,
  logger,
  state,
  storage,
  timers,
  type AudioSource,
  type HttpTransferTask,
  type Timeout,
} from 'rapp'
import { uploadBirdAudio, type IdentifySuccessResponse } from './birdApi'

export type AppPhase = 'idle' | 'recording' | 'uploading' | 'done' | 'error'

export interface HistoryItem {
  id: string
  timeText: string
  species: string
  scientificName: string
  confidenceText: string
  summary: string
  barkText: string
  sourceLabel: string
}

const SETTINGS_KEY = 'birdspotter_settings_v1'
const HISTORY_KEY = 'birdspotter_history_v1'
const DURATION_OPTIONS = [3, 5, 8, 10] as const
const MAX_HISTORY_ITEMS = 20

function formatNowTime(): string {
  const d = new Date()
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  const ss = String(d.getSeconds()).padStart(2, '0')
  return `${hh}:${mm}:${ss}`
}

function describeSource(source: AudioSource): { shortLabel: string; detailLabel: string } {
  if (source.kind === 'glasses' && source.channelId === 'microphone.4mic') {
    return {
      shortLabel: '眼镜四麦',
      detailLabel: `眼镜四麦全向 (${source.sampleRate}Hz)`,
    }
  }
  if (source.kind === 'glasses' && source.channelId === 'microphone.24h') {
    return {
      shortLabel: '眼镜语音麦',
      detailLabel: `眼镜全天智记 (${source.sampleRate}Hz)`,
    }
  }
  if (source.kind === 'glasses') {
    return {
      shortLabel: '眼镜麦',
      detailLabel: `${source.label || '眼镜麦克风'} (${source.sampleRate}Hz)`,
    }
  }
  if (source.provenance === 'simulator') {
    return {
      shortLabel: '模拟器麦',
      detailLabel: `模拟器音频源 (${source.sampleRate}Hz)`,
    }
  }
  return {
    shortLabel: '手机麦',
    detailLabel: `${source.label || '手机麦克风'} (${source.sampleRate}Hz)`,
  }
}

function selectPreferredSource(sources: readonly AudioSource[]): AudioSource | null {
  if (sources.length === 0) return null
  return (
    sources.find((s) => s.kind === 'glasses' && s.channelId === 'microphone.4mic') ??
    sources.find((s) => s.kind === 'glasses') ??
    sources[0] ??
    null
  )
}

function formatErrorMessage(err: unknown): string {
  if (err instanceof Error && err.message) {
    return err.message
  }
  if (err && typeof err === 'object') {
    const maybeObj = err as Record<string, unknown>
    if (typeof maybeObj.message === 'string' && maybeObj.message) {
      return maybeObj.message
    }
    if (typeof maybeObj.code === 'string' && maybeObj.code) {
      if (maybeObj.code === 'PERMISSION_DENIED') {
        return '麦克风权限被拒绝，请在系统设置中开启'
      }
      if (maybeObj.code === 'CANCELLED') {
        return '已取消'
      }
      if (maybeObj.code === 'TIMEOUT') {
        return '上传或识别超时，请检查网络'
      }
      if (maybeObj.code === 'NETWORK_ERROR') {
        return '网络连接失败，请确认 bird.blowhail.com 可访问'
      }
      return `操作失败 (${maybeObj.code})`
    }
  }
  return String(err || '未知错误')
}

class BirdController {
  // 共享给 GlassesScene 与 PhoneScene 的响应式 UI 状态
  readonly phase = state<AppPhase>('idle')
  readonly statusTitle = state('听声识鸟')
  readonly statusSubtitle = state('按确认开始录制 5 秒鸟声')
  readonly detailLine = state('服务端：bird.blowhail.com · 默认开启 Bark 推送')
  readonly primaryBtnLabel = state('开始识鸟')
  readonly secondaryBtnLabel = state('时长 5s')
  readonly pushBtnLabel = state('Bark: 开')
  readonly progress = state(0)
  readonly sourceShortLabel = state('检测麦中')
  readonly sourceDetailLabel = state('正在检测麦克风...')
  readonly token = state('')
  readonly tokenSavedHint = state('Token 未设置（若后端未开启鉴权可留空）')
  readonly durationSec = state(5)
  readonly pushEnabled = state(true)
  readonly isBusy = state(false)
  readonly history = state<HistoryItem>([])

  private initialized = false
  private activeSource: AudioSource | null = null
  private recordingTimer: Timeout | null = null
  private recordingStartMs = 0
  private finishingRecording = false
  private activeUploadTask: HttpTransferTask | null = null
  private activeOperationId = 0

  async init(): Promise<void> {
    if (this.initialized) return
    this.initialized = true

    await this.loadPersistedState()
    this.bindAudioEvents()
    await this.refreshAudioSource()
    this.syncIdleLabels()
  }

  private async loadPersistedState(): Promise<void> {
    try {
      const saved = await storage.get(SETTINGS_KEY)
      if (saved && typeof saved === 'object' && !Array.isArray(saved)) {
        if (typeof saved.token === 'string') {
          this.token.set(saved.token)
          this.updateTokenHint(saved.token)
        }
        if (typeof saved.pushEnabled === 'boolean') {
          this.pushEnabled.set(saved.pushEnabled)
          this.pushBtnLabel.set(saved.pushEnabled ? 'Bark: 开' : 'Bark: 关')
        }
        if (typeof saved.durationSec === 'number' && saved.durationSec >= 3 && saved.durationSec <= 15) {
          this.durationSec.set(saved.durationSec)
          this.secondaryBtnLabel.set(`时长 ${saved.durationSec}s`)
        }
      }
    } catch (err) {
      logger.warn(`[BirdSpotter] failed to load settings: ${String(err)}`)
    }

    try {
      const savedHistory = await storage.get(HISTORY_KEY)
      if (Array.isArray(savedHistory)) {
        const items: HistoryItem[] = []
        for (const raw of savedHistory) {
          if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
          const it = raw as Record<string, unknown>
          items.push({
            id: typeof it.id === 'string' ? it.id : String(Date.now()),
            timeText: typeof it.timeText === 'string' ? it.timeText : '',
            species: typeof it.species === 'string' ? it.species : '未知鸟类',
            scientificName: typeof it.scientificName === 'string' ? it.scientificName : '',
            confidenceText: typeof it.confidenceText === 'string' ? it.confidenceText : '',
            summary: typeof it.summary === 'string' ? it.summary : '',
            barkText: typeof it.barkText === 'string' ? it.barkText : '',
            sourceLabel: typeof it.sourceLabel === 'string' ? it.sourceLabel : '',
          })
          if (items.length >= MAX_HISTORY_ITEMS) break
        }
        this.history.set(items)
      }
    } catch (err) {
      logger.warn(`[BirdSpotter] failed to load history: ${String(err)}`)
    }
  }

  private async saveSettings(): Promise<void> {
    try {
      await storage.set(SETTINGS_KEY, {
        token: this.token.get(),
        pushEnabled: this.pushEnabled.get(),
        durationSec: this.durationSec.get(),
      })
    } catch (err) {
      logger.warn(`[BirdSpotter] failed to save settings: ${String(err)}`)
    }
  }

  private async saveHistory(items: readonly HistoryItem[]): Promise<void> {
    try {
      await storage.set(HISTORY_KEY, items.map((item) => ({
        id: item.id,
        timeText: item.timeText,
        species: item.species,
        scientificName: item.scientificName,
        confidenceText: item.confidenceText,
        summary: item.summary,
        barkText: item.barkText,
        sourceLabel: item.sourceLabel,
      })))
    } catch (err) {
      logger.warn(`[BirdSpotter] failed to save history: ${String(err)}`)
    }
  }

  private bindAudioEvents(): void {
    audioCapture.onError((error) => {
      logger.warn(`[BirdSpotter] audioCapture error: ${error.code} ${error.message ?? ''}`)
      if (this.phase.get() === 'recording') {
        this.clearRecordingTimer()
        this.isBusy.set(false)
        this.phase.set('error')
        this.statusTitle.set('录音中断')
        this.statusSubtitle.set(formatErrorMessage(error))
        this.primaryBtnLabel.set('重新识鸟')
        this.secondaryBtnLabel.set(`时长 ${this.durationSec.get()}s`)
      }
    })

    audioCapture.onSourceChanged((change) => {
      if (change.stopped && this.phase.get() === 'recording' && !this.finishingRecording) {
        this.clearRecordingTimer()
        this.isBusy.set(false)
        this.phase.set('error')
        this.statusTitle.set('麦克风已断开')
        this.statusSubtitle.set('请检查眼镜或模拟器连接后重试')
        this.primaryBtnLabel.set('重新识鸟')
        this.secondaryBtnLabel.set(`时长 ${this.durationSec.get()}s`)
      }
      if (change.active.length > 0) {
        const preferred = selectPreferredSource(change.active)
        if (preferred) {
          this.activeSource = preferred
          const desc = describeSource(preferred)
          this.sourceShortLabel.set(desc.shortLabel)
          this.sourceDetailLabel.set(desc.detailLabel)
        }
      }
    })
  }

  async refreshAudioSource(): Promise<AudioSource | null> {
    try {
      const caps = await audioCapture.capabilities()
      const sources = caps.sources.length > 0 ? caps.sources : await audioCapture.sources()
      const preferred = selectPreferredSource(sources)
      this.activeSource = preferred
      if (!caps.available || !preferred) {
        this.sourceShortLabel.set('无可用麦')
        this.sourceDetailLabel.set('未检测到可用麦克风（请先配对眼镜或模拟器）')
        return null
      }
      const desc = describeSource(preferred)
      this.sourceShortLabel.set(desc.shortLabel)
      this.sourceDetailLabel.set(desc.detailLabel)
      return preferred
    } catch (err) {
      logger.warn(`[BirdSpotter] refreshAudioSource error: ${String(err)}`)
      this.activeSource = null
      this.sourceShortLabel.set('检测失败')
      this.sourceDetailLabel.set(`麦克风查询失败：${formatErrorMessage(err)}`)
      return null
    }
  }

  private updateTokenHint(value: string): void {
    const trimmed = value.trim()
    if (!trimmed) {
      this.tokenSavedHint.set('Token 未设置（若后端未开启鉴权可留空）')
    } else {
      const masked = trimmed.length <= 4 ? '****' : `${trimmed.slice(0, 2)}***${trimmed.slice(-2)}`
      this.tokenSavedHint.set(`已保存 Token：${masked}`)
    }
  }

  async saveToken(rawToken?: string): Promise<void> {
    const nextToken = (rawToken ?? this.token.get()).trim()
    this.token.set(nextToken)
    this.updateTokenHint(nextToken)
    await this.saveSettings()
  }

  async setDuration(sec: number): Promise<void> {
    if (this.phase.get() === 'recording') return
    this.durationSec.set(sec)
    this.secondaryBtnLabel.set(`时长 ${sec}s`)
    if (this.phase.get() === 'idle') {
      this.statusSubtitle.set(`按确认开始录制 ${sec} 秒鸟声`)
    }
    await this.saveSettings()
  }

  async cycleDuration(): Promise<void> {
    if (this.phase.get() === 'recording' || this.phase.get() === 'uploading') return
    const current = this.durationSec.get()
    const idx = DURATION_OPTIONS.indexOf(current as (typeof DURATION_OPTIONS)[number])
    const next = DURATION_OPTIONS[(idx + 1) % DURATION_OPTIONS.length] ?? 5
    await this.setDuration(next)
  }

  async togglePush(): Promise<void> {
    const next = !this.pushEnabled.get()
    this.pushEnabled.set(next)
    this.pushBtnLabel.set(next ? 'Bark: 开' : 'Bark: 关')
    if (this.phase.get() === 'idle') {
      this.detailLine.set(`服务端：bird.blowhail.com · ${next ? '开启' : '关闭'} Bark 推送`)
    }
    await this.saveSettings()
  }

  async clearHistory(): Promise<void> {
    this.history.set([])
    await this.saveHistory([])
  }

  private syncIdleLabels(): void {
    const sec = this.durationSec.get()
    const pushText = this.pushEnabled.get() ? '开启' : '关闭'
    this.phase.set('idle')
    this.isBusy.set(false)
    this.progress.set(0)
    this.statusTitle.set('听声识鸟')
    this.statusSubtitle.set(`按确认开始录制 ${sec} 秒鸟声`)
    this.detailLine.set(`服务端：bird.blowhail.com · ${pushText} Bark 推送`)
    this.primaryBtnLabel.set('开始识鸟')
    this.secondaryBtnLabel.set(`时长 ${sec}s`)
    this.pushBtnLabel.set(this.pushEnabled.get() ? 'Bark: 开' : 'Bark: 关')
  }

  private clearRecordingTimer(): void {
    if (this.recordingTimer !== null) {
      timers.clearInterval(this.recordingTimer)
      this.recordingTimer = null
    }
  }

  /**
   * 主按钮行为：
   * - idle / done / error -> 开始录音识别
   * - recording -> 提前结束录音并立即上传识别
   * - uploading -> 取消当前上传
   */
  async handlePrimaryAction(): Promise<void> {
    const current = this.phase.get()
    if (current === 'recording') {
      await this.finishRecordingAndUpload()
      return
    }
    if (current === 'uploading') {
      await this.cancelActive()
      return
    }
    await this.startIdentify()
  }

  /**
   * 次按钮行为：
   * - recording -> 取消录音
   * - 其他状态 -> 切换录制时长 (3s / 5s / 8s / 10s)
   */
  async handleSecondaryAction(): Promise<void> {
    if (this.phase.get() === 'recording') {
      await this.cancelActive()
      return
    }
    await this.cycleDuration()
  }

  async startIdentify(): Promise<void> {
    if (this.phase.get() === 'recording' || this.phase.get() === 'uploading') {
      return
    }

    const opId = ++this.activeOperationId
    this.finishingRecording = false

    const source = await this.refreshAudioSource()
    if (!source) {
      this.phase.set('error')
      this.statusTitle.set('无可用麦克风')
      this.statusSubtitle.set('请确认已连接眼镜或 PC 模拟器')
      this.detailLine.set('在手机 App 开发者工具中完成设备配对后重试')
      this.primaryBtnLabel.set('重试')
      return
    }

    const sec = this.durationSec.get()
    const totalMs = sec * 1000
    const sourceDesc = describeSource(source)

    this.phase.set('recording')
    this.isBusy.set(true)
    this.progress.set(0)
    this.statusTitle.set(`正在收音 ${sec.toFixed(1)}s`)
    this.statusSubtitle.set(`声源：${sourceDesc.detailLabel}`)
    this.detailLine.set('录音中，可等待自动识别或点「立即识别」')
    this.primaryBtnLabel.set('立即识别')
    this.secondaryBtnLabel.set('取消录音')

    try {
      await audioCapture.startRecording({
        sources: [source],
        mode: 'independent',
        onSourceLoss: 'stopAll',
        destination: {
          directory: 'recordings',
          stem: `bird_${Date.now()}`,
        },
      })
    } catch (err) {
      if (opId !== this.activeOperationId) return
      logger.error(`[BirdSpotter] startRecording failed: ${String(err)}`)
      this.isBusy.set(false)
      this.phase.set('error')
      this.statusTitle.set('无法启动录音')
      this.statusSubtitle.set(formatErrorMessage(err))
      this.detailLine.set('请检查麦克风权限或重新连接设备')
      this.primaryBtnLabel.set('重试')
      this.secondaryBtnLabel.set(`时长 ${sec}s`)
      return
    }

    if (opId !== this.activeOperationId) {
      await this.safeStopRecordingAndStream(true)
      return
    }

    this.recordingStartMs = Date.now()
    this.clearRecordingTimer()
    this.recordingTimer = timers.setInterval(() => {
      if (opId !== this.activeOperationId || this.phase.get() !== 'recording') {
        this.clearRecordingTimer()
        return
      }
      const elapsed = Date.now() - this.recordingStartMs
      const remainingSec = Math.max(0, (totalMs - elapsed) / 1000)
      const pct = Math.min(100, Math.round((elapsed / totalMs) * 100))
      this.progress.set(pct)
      this.statusTitle.set(`正在收音 ${remainingSec.toFixed(1)}s`)
      if (elapsed >= totalMs) {
        this.clearRecordingTimer()
        void this.finishRecordingAndUpload()
      }
    }, 100)
  }

  private async safeStopRecordingAndStream(cancel: boolean): Promise<string | null> {
    let segmentPath: string | null = null
    try {
      if (cancel) {
        const res = await audioCapture.cancelRecording()
        if (res.cancelled) {
          await audioCapture.stopStream().catch(() => undefined)
        }
      } else {
        const res = await audioCapture.stopRecording()
        segmentPath = res.segments[0]?.path ?? null
        await audioCapture.stopStream().catch(() => undefined)
      }
    } catch (err) {
      logger.warn(`[BirdSpotter] stop/cancel recording error: ${String(err)}`)
      if (!cancel) {
        await audioCapture.stopStream().catch(() => undefined)
      }
    }
    return segmentPath
  }

  async finishRecordingAndUpload(): Promise<void> {
    if (this.phase.get() !== 'recording' || this.finishingRecording) {
      return
    }
    this.finishingRecording = true
    const opId = this.activeOperationId
    this.clearRecordingTimer()

    this.phase.set('uploading')
    this.progress.set(10)
    this.statusTitle.set('正在上传识别...')
    this.statusSubtitle.set('正在打包音频并发送至 bird.blowhail.com')
    this.detailLine.set('服务端 BirdNET 3.0 推理中，请稍候...')
    this.primaryBtnLabel.set('取消上传')
    this.secondaryBtnLabel.set(`时长 ${this.durationSec.get()}s`)

    let segmentPath: string | null = null
    try {
      const rec = await audioCapture.stopRecording()
      await audioCapture.stopStream().catch(() => undefined)
      const segment = rec.segments[0]
      if (!segment || !segment.path) {
        throw new Error('未采集到有效音频文件，请重试')
      }
      segmentPath = segment.path

      if (opId !== this.activeOperationId) {
        return
      }

      const byteKb = Math.max(1, Math.round(segment.bytes / 1024))
      const durSec = (segment.durationMicros / 1_000_000).toFixed(1)
      this.statusSubtitle.set(`音频 ${durSec}s · ${byteKb} KB · 上传中...`)

      const response = await uploadBirdAudio(segment.path, {
        token: this.token.get(),
        push: this.pushEnabled.get(),
        onTaskCreated: (task) => {
          this.activeUploadTask = task
        },
        onProgress: (pct) => {
          if (opId === this.activeOperationId && this.phase.get() === 'uploading') {
            this.progress.set(pct)
            if (pct >= 100) {
              this.statusSubtitle.set('上传完成，等待 BirdNET 推理结果...')
            }
          }
        },
      })

      if (opId !== this.activeOperationId) {
        return
      }

      this.applyIdentifyResult(response)
    } catch (err) {
      if (opId !== this.activeOperationId) {
        return
      }
      logger.warn(`[BirdSpotter] identify failed: ${String(err)}`)
      this.phase.set('error')
      this.isBusy.set(false)
      this.progress.set(0)
      this.statusTitle.set('识别失败')
      this.statusSubtitle.set(formatErrorMessage(err))
      this.detailLine.set('请检查网络、HTTPS 域名或 API Token 后重试')
      this.primaryBtnLabel.set('重试')
      this.secondaryBtnLabel.set(`时长 ${this.durationSec.get()}s`)
    } finally {
      this.activeUploadTask = null
      this.finishingRecording = false
      if (segmentPath) {
        await files.promises.unlink(segmentPath).catch(() => undefined)
      }
    }
  }

  private applyIdentifyResult(res: IdentifySuccessResponse): void {
    this.phase.set('done')
    this.isBusy.set(false)
    this.progress.set(100)
    this.primaryBtnLabel.set('再次识鸟')
    this.secondaryBtnLabel.set(`时长 ${this.durationSec.get()}s`)

    const top = res.detections[0]
    const barkText = res.bark?.pushed
      ? 'Bark 已推送'
      : this.pushEnabled.get()
        ? '未触发推送'
        : 'Bark 已关'

    if (!top || res.count === 0) {
      this.statusTitle.set('未检测到鸟声')
      this.statusSubtitle.set('当前片段未命中杭州地区鸟类物种')
      this.detailLine.set(`可延长录音时长或贴近声源后重试 · ${barkText}`)
      return
    }

    const confPct = `${Math.round(top.confidence * 100)}%`
    this.statusTitle.set(`${top.species}  ${confPct}`)
    const sciPart = top.scientific_name ? `${top.scientific_name} · ` : ''
    this.statusSubtitle.set(`${sciPart}共识别 ${res.count} 种 · ${barkText}`)
    this.detailLine.set(res.summary || `${top.species} ${top.confidence.toFixed(2)}`)

    const entry: HistoryItem = {
      id: `${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      timeText: formatNowTime(),
      species: top.species,
      scientificName: top.scientific_name,
      confidenceText: confPct,
      summary: res.summary || `${top.species} ${top.confidence.toFixed(2)}`,
      barkText,
      sourceLabel: this.sourceShortLabel.get(),
    }

    const nextHistory = [entry, ...this.history.get()].slice(0, MAX_HISTORY_ITEMS)
    this.history.set(nextHistory)
    void this.saveHistory(nextHistory)
  }

  async cancelActive(): Promise<void> {
    const current = this.phase.get()
    this.activeOperationId++
    this.clearRecordingTimer()
    this.finishingRecording = false

    if (current === 'recording') {
      await this.safeStopRecordingAndStream(true)
    } else if (current === 'uploading' && this.activeUploadTask) {
      await this.activeUploadTask.cancel().catch(() => undefined)
      this.activeUploadTask = null
    }

    this.syncIdleLabels()
    this.detailLine.set('已取消当前操作，随时可重新开始')
  }
}

export const birdController = new BirdController()
