import {
  Button,
  Column,
  Image,
  Progress,
  Row,
  Space,
  Text,
  UIScene,
  state,
  type Size,
  type UI,
} from 'rapp'
import { birdController } from './birdController'

const hudColors = {
  background: 0x000000,
  surface: 0x0d1f19,
  border: 0x1e4a3b,
  textPrimary: 0xf4fff9,
  textMuted: 0x9ec4b4,
  accent: 0x7ce8b5,
  track: 0x19382d,
}

export class GlassesBirdScene extends UIScene {
  private readonly width = state(540)
  private readonly height = state(220)
  private readonly contentWidth = state(508)
  private readonly primaryBtnWidth = state(196)
  private readonly secondaryBtnWidth = state(146)
  private readonly pushBtnWidth = state(142)

  protected override onResize(size: Size): void {
    super.onResize(size)
    this.width.set(size.width)
    this.height.set(size.height)
    const inner = Math.max(240, size.width - 32)
    this.contentWidth.set(inner)
    const gapTotal = 24
    const usable = Math.max(210, inner - gapTotal)
    this.primaryBtnWidth.set(Math.floor(usable * 0.4))
    this.secondaryBtnWidth.set(Math.floor(usable * 0.3))
    this.pushBtnWidth.set(Math.max(80, usable - Math.floor(usable * 0.4) - Math.floor(usable * 0.3)))
  }

  protected override buildContent(): UI {
    this.setFocusWrapEnabled(true)

    return Column({ justify: 'between' }, [
      // 顶部状态栏：应用图标 + 标题 + 当前麦克风来源
      Row({ align: 'center', justify: 'between' }, [
        Row({ align: 'center' }, [
          Image({ res: '@app_icon.svg' }).style({ width: 22, height: 22, borderRadius: 6 }),
          Space(8),
          Text({ str: '听声识鸟' }).style({
            width: 110,
            height: 22,
            fontSize: 16,
            textColor: hudColors.accent,
          }),
        ]),
        Text({ gravity: 'centerEnd', str: birdController.sourceShortLabel }).style({
          width: 160,
          height: 22,
          fontSize: 14,
          textColor: hudColors.textMuted,
        }),
      ]).style({ width: this.contentWidth, height: 24 }),

      // 中间核心识别结果 / 收音倒计时区
      Column({ justify: 'center' }, [
        Text({ str: birdController.statusTitle, maxLines: 1 }).style({
          width: this.contentWidth,
          height: 38,
          fontSize: 28,
          textColor: hudColors.textPrimary,
        }),
        Space(4),
        Text({ str: birdController.statusSubtitle, maxLines: 1 }).style({
          width: this.contentWidth,
          height: 22,
          fontSize: 15,
          textColor: hudColors.accent,
        }),
        Space(4),
        Text({ str: birdController.detailLine, maxLines: 1 }).style({
          width: this.contentWidth,
          height: 20,
          fontSize: 13,
          textColor: hudColors.textMuted,
        }),
        Space(8),
        Progress({ value: birdController.progress, min: 0, max: 100 }).style({
          width: this.contentWidth,
          height: 5,
          trackColor: hudColors.track,
          fillColor: hudColors.accent,
        }),
      ]).style({
        width: this.contentWidth,
        height: 110,
        padding: 10,
        background: hudColors.surface,
        borderRadius: 14,
      }),

      // 底部快捷交互按钮行（镜腿/指环左右切换焦点 + 确认触发）
      Row({ align: 'center' }, [
        Button({ label: birdController.primaryBtnLabel })
          .design({ kind: 'primary' })
          .style({ width: this.primaryBtnWidth, height: 42, borderRadius: 12 })
          .onClick(() => {
            void birdController.handlePrimaryAction()
          }),
        Space(12),
        Button({ label: birdController.secondaryBtnLabel })
          .design({ kind: 'secondary' })
          .style({ width: this.secondaryBtnWidth, height: 42, borderRadius: 12 })
          .onClick(() => {
            void birdController.handleSecondaryAction()
          }),
        Space(12),
        Button({ label: birdController.pushBtnLabel })
          .design({ kind: 'quiet' })
          .style({ width: this.pushBtnWidth, height: 42, borderRadius: 12 })
          .onClick(() => {
            void birdController.togglePush()
          }),
      ]).style({ width: this.contentWidth, height: 44 }),
    ]).style({
      width: this.width,
      height: this.height,
      padding: 16,
      background: hudColors.background,
    })
  }
}
