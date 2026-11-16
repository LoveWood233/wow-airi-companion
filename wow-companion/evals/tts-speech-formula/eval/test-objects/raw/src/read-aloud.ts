import type { ReadAloud } from '@wow-companion/evals-tts-speech-formula'

/** The markdown as the model wrote it. This is wow-companion without formula speech, the lower reference. */
export const readAloud: ReadAloud = async markdown => markdown
