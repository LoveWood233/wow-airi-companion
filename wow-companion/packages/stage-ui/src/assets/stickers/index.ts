import affectionate from './wow-companion-affectionate.png'
import agree from './wow-companion-agree.png'
import angry from './wow-companion-angry.png'
import awkward from './wow-companion-awkward.png'
import celebrate from './wow-companion-celebrate.png'
import confused from './wow-companion-confused.png'
import disagree from './wow-companion-disagree.png'
import happy from './wow-companion-happy.png'
import sad from './wow-companion-sad.png'
import surprised from './wow-companion-surprised.png'
import thanks from './wow-companion-thanks.png'
import tired from './wow-companion-tired.png'

/** Static wow-companion artwork shared by the catalog and saved chat slices. */
export const chatStickers = [
  { id: 'wow-companion-happy', description: 'Happy', src: happy, emotions: ['happy'] as const },
  { id: 'wow-companion-sad', description: 'Sad', src: sad, emotions: ['sad'] as const },
  { id: 'wow-companion-confused', description: 'Confused', src: confused, emotions: ['confused'] as const },
  { id: 'wow-companion-surprised', description: 'Surprised', src: surprised, emotions: ['surprised'] as const },
  { id: 'wow-companion-thanks', description: 'Thank you', src: thanks, emotions: ['thanks', 'affectionate'] as const },
  { id: 'wow-companion-celebrate', description: 'Celebration', src: celebrate, emotions: ['celebrate', 'happy'] as const },
  { id: 'wow-companion-angry', description: 'Angry', src: angry, emotions: ['angry'] as const },
  { id: 'wow-companion-tired', description: 'Tired', src: tired, emotions: ['tired'] as const },
  { id: 'wow-companion-affectionate', description: 'Love', src: affectionate, emotions: ['affectionate', 'happy'] as const },
  { id: 'wow-companion-awkward', description: 'Awkward', src: awkward, emotions: ['awkward'] as const },
  { id: 'wow-companion-agree', description: 'Yes', src: agree, emotions: ['agree'] as const },
  { id: 'wow-companion-disagree', description: 'No thanks', src: disagree, emotions: ['disagree'] as const },
] as const
