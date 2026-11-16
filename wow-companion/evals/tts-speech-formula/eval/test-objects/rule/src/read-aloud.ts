import type { ReadAloud } from '@wow-companion/evals-tts-speech-formula'

import { toSpeechText } from '@wow-companion/core-agent'
import { voiceLanguage } from '@wow-companion/evals-tts-speech-formula'

/** `toSpeechText` of `@wow-companion/core-agent`, the rule engine that wow-companion ships. The voice language selects the formula language. */
export const readAloud: ReadAloud = async (markdown, language) => toSpeechText(markdown, { language: voiceLanguage[language] })
