import {
  Button,
  Column,
  ForEach,
  Image,
  Progress,
  Row,
  Scroll,
  Space,
  Text,
  TextField,
  UIScene,
  state,
  textFieldController,
  type Size,
  type UI,
} from 'rapp'
import { DEFAULT_IDENTIFY_ENDPOINT } from './birdApi'
import { birdController } from './birdController'

const phoneColors = {
  background: 0x08120f,
  card: 0x11231d,
  subCard: 0x173028,
  textPrimary: 0xf4fff9,
  textMuted: 0x9ec4b4,
  accent: 0x7ce8b5,
  track: 0x1c3d32,
  inputBg: 0x0a1914,
}

export class PhoneBirdScene extends UIScene {
  private readonly width = state(375)
  private readonly height = state(760)
  private readonly cardWidth = state(343)
  private readonly innerWidth = state(315)
  private readonly halfBtnWidth = state(152)
  private readonly chipWidth = state(72)
  private readonly tokenFieldController = textFieldController()

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.width.set(size.width)
    this.height.set(size.height)
    const cw = Math.max(260, size.width - 32)
    const iw = Math.max(232, cw - 28)
    this.cardWidth.set(cw)
    this.innerWidth.set(iw)
    this.halfBtnWidth.set(Math.floor((iw - 10) / 2))
    this.chipWidth.set(Math.floor((iw - 24) / 4))
  }

  protected override buildContent(): UI {
    return Scroll({ axis: 'vertical' }, [
      Column({}, [
        // 顶部标题栏
        Row({ align: 'center', justify: 'between' }, [
          Row({ align: 'center' }, [
            Image({ res: '@app_icon.svg' }).style({ width: 32, height: 32, borderRadius: 8 }),
            Space(10),
            Column({}, [
              Text({ str: '听声识鸟 · BirdSpotter' }).style({
                width: 210,
                height: 24,
                fontSize: 18,
                textColor: phoneColors.textPrimary,
              }),
              Text({ str: birdController.sourceDetailLabel, maxLines: 1 }).style({
                width: 220,
                height: 18,
                fontSize: 12,
                textColor: phoneColors.accent,
              }),
            ]),
          ]),
          Button({ label: '刷新麦' })
            .design({ kind: 'quiet' })
            .style({ width: 72, height: 32, borderRadius: 8 })
            .onClick(() => {
              void birdController.refreshAudioSource()
            }),
        ]).style({ width: this.cardWidth, height: 48 }),

        Space(12),

        // 实时状态与最新识别结果卡片
        Column({}, [
          Text({ str: birdController.statusTitle, maxLines: 2 }).style({
            width: this.innerWidth,
            height: 36,
            fontSize: 24,
            textColor: phoneColors.textPrimary,
          }),
          Space(6),
          Text({ str: birdController.statusSubtitle, maxLines: 2 }).style({
            width: this.innerWidth,
            height: 24,
            fontSize: 14,
            textColor: phoneColors.accent,
          }),
          Space(6),
          Text({ str: birdController.detailLine, maxLines: 3 }).style({
            width: this.innerWidth,
            height: 40,
            fontSize: 13,
            textColor: phoneColors.textMuted,
          }),
          Space(10),
          Progress({ value: birdController.progress, min: 0, max: 100 }).style({
            width: this.innerWidth,
            height: 6,
            trackColor: phoneColors.track,
            fillColor: phoneColors.accent,
          }),
          Space(14),
          Row({}, [
            Button({ label: birdController.primaryBtnLabel })
              .design({ kind: 'primary' })
              .style({ width: this.halfBtnWidth, height: 44, borderRadius: 12 })
              .onClick(() => {
                void birdController.handlePrimaryAction()
              }),
            Space(10),
            Button({ label: birdController.pushBtnLabel })
              .design({ kind: 'secondary' })
              .style({ width: this.halfBtnWidth, height: 44, borderRadius: 12 })
              .onClick(() => {
                void birdController.togglePush()
              }),
          ]).style({ width: this.innerWidth, height: 44 }),
          Space(10),
          // 录音时长快捷选择
          Row({ align: 'center' }, [
            Button({ label: '3秒' })
              .design({ kind: 'quiet' })
              .style({ width: this.chipWidth, height: 34, borderRadius: 8 })
              .onClick(() => {
                void birdController.setDuration(3)
              }),
            Space(8),
            Button({ label: '5秒' })
              .design({ kind: 'quiet' })
              .style({ width: this.chipWidth, height: 34, borderRadius: 8 })
              .onClick(() => {
                void birdController.setDuration(5)
              }),
            Space(8),
            Button({ label: '8秒' })
              .design({ kind: 'quiet' })
              .style({ width: this.chipWidth, height: 34, borderRadius: 8 })
              .onClick(() => {
                void birdController.setDuration(8)
              }),
            Space(8),
            Button({ label: '10秒' })
              .design({ kind: 'quiet' })
              .style({ width: this.chipWidth, height: 34, borderRadius: 8 })
              .onClick(() => {
                void birdController.setDuration(10)
              }),
          ]).style({ width: this.innerWidth, height: 36 }),
        ]).style({
          width: this.cardWidth,
          padding: 14,
          background: phoneColors.card,
          borderRadius: 16,
        }),

        Space(14),

        // 服务端配置卡片（Endpoint + API Token）
        Column({}, [
          Text({ str: '服务端配置' }).style({
            width: this.innerWidth,
            height: 22,
            fontSize: 15,
            textColor: phoneColors.textPrimary,
          }),
          Space(6),
          Text({ str: `POST ${DEFAULT_IDENTIFY_ENDPOINT}`, maxLines: 2 }).style({
            width: this.innerWidth,
            height: 20,
            fontSize: 12,
            textColor: phoneColors.textMuted,
          }),
          Space(10),
          TextField({
            bind: birdController.token,
            controller: this.tokenFieldController,
            placeholder: '输入 API Token（若未开启鉴权可留空）',
            maxLength: 128,
            imeAction: 'done',
            softKeyboard: 'auto',
          })
            .style({
              width: this.innerWidth,
              height: 40,
              padding: 8,
              fontSize: 14,
              textColor: phoneColors.textPrimary,
              background: phoneColors.inputBg,
              borderRadius: 10,
            })
            .onEvent('submit', () => {
              void birdController.saveToken()
              void this.tokenFieldController.hideKeyboard().catch(() => undefined)
            }),
          Space(8),
          Row({ align: 'center', justify: 'between' }, [
            Text({ str: birdController.tokenSavedHint, maxLines: 1 }).style({
              width: 210,
              height: 20,
              fontSize: 12,
              textColor: phoneColors.textMuted,
            }),
            Button({ label: '保存 Token' })
              .design({ kind: 'secondary' })
              .style({ width: 92, height: 34, borderRadius: 8 })
              .onClick(() => {
                void birdController.saveToken()
                void this.tokenFieldController.hideKeyboard().catch(() => undefined)
              }),
          ]).style({ width: this.innerWidth, height: 36 }),
        ]).style({
          width: this.cardWidth,
          padding: 14,
          background: phoneColors.card,
          borderRadius: 16,
        }),

        Space(14),

        // 最近识别历史卡片
        Column({}, [
          Row({ align: 'center', justify: 'between' }, [
            Text({ str: '最近识别记录' }).style({
              width: 180,
              height: 24,
              fontSize: 15,
              textColor: phoneColors.textPrimary,
            }),
            Button({ label: '清空' })
              .design({ kind: 'quiet' })
              .style({ width: 64, height: 30, borderRadius: 8 })
              .onClick(() => {
                void birdController.clearHistory()
              }),
          ]).style({ width: this.innerWidth, height: 32 }),
          Space(8),
          Column({}, [
            ForEach(
              birdController.history,
              (item) => {
                Column({}, [
                  Row({ align: 'center', justify: 'between' }, [
                    Text({ str: `${item.species} ${item.confidenceText}`, maxLines: 1 }).style({
                      width: 200,
                      height: 22,
                      fontSize: 15,
                      textColor: phoneColors.textPrimary,
                    }),
                    Text({ gravity: 'centerEnd', str: item.timeText }).style({
                      width: 84,
                      height: 20,
                      fontSize: 12,
                      textColor: phoneColors.textMuted,
                    }),
                  ]).style({ width: 291, height: 22 }),
                  Space(4),
                  Text({ str: item.summary, maxLines: 2 }).style({
                    width: 291,
                    height: 20,
                    fontSize: 12,
                    textColor: phoneColors.accent,
                  }),
                  Space(2),
                  Text({ str: `${item.sourceLabel} · ${item.barkText}`, maxLines: 1 }).style({
                    width: 291,
                    height: 18,
                    fontSize: 11,
                    textColor: phoneColors.textMuted,
                  }),
                ]).style({
                  width: this.innerWidth,
                  padding: 12,
                  background: phoneColors.subCard,
                  borderRadius: 12,
                })
                Space(8)
              },
              (item) => item.id,
            ),
          ]).style({ width: this.innerWidth }),
        ]).style({
          width: this.cardWidth,
          padding: 14,
          background: phoneColors.card,
          borderRadius: 16,
        }),

        Space(24),
      ]).style({ width: this.width, padding: 16 }),
    ]).style({
      width: this.width,
      height: this.height,
      background: phoneColors.background,
    })
  }
}
