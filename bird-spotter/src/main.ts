import { appContext, logger } from 'rapp'
import { birdController } from './birdController'
import { GlassesBirdScene } from './GlassesBirdScene'
import { PhoneBirdScene } from './PhoneBirdScene'

export async function main(_argv: string[]) {
  await birdController.init()

  const tasks = [
    appContext.runScene(GlassesBirdScene, { on: 'glasses' }).catch((err) => {
      logger.warn(`[BirdSpotter] glasses scene unavailable: ${String(err)}`)
    }),
    appContext.runScene(PhoneBirdScene, { on: 'phone' }).catch((err) => {
      logger.warn(`[BirdSpotter] phone scene unavailable: ${String(err)}`)
    }),
  ]

  await Promise.all(tasks)
}
