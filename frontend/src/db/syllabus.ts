import type { GsPaper } from './database';

export type ExamTrack = 'UPSC' | 'APPSC' | 'BOTH';

export interface SyllabusNode {
  id: string;
  exam: ExamTrack;
  paper: GsPaper;
  subject: string;
  title: string;
  keywords: string[];
  appscExtension?: string;
}

export const OFFICIAL_SYLLABUS: SyllabusNode[] = [
  // GS-I
  {
    id: 'gs1-modern-history',
    exam: 'UPSC',
    paper: 'GS-I',
    subject: 'Modern History',
    title: 'Freedom Struggle, Constitutional Reforms & Personalities',
    keywords: ['gandhi', 'congress', 'viceroy', 'act of 1935', 'quit india', 'swadeshi', 'freedom struggle'],
  },
  {
    id: 'gs1-art-culture',
    exam: 'BOTH',
    paper: 'GS-I',
    subject: 'Art & Culture',
    title: 'Architecture, Heritage Sites, GI Tags & Classical Arts',
    keywords: ['unesco', 'temple', 'archaeology', 'gi tag', 'heritage', 'stupa', 'sculpture'],
    appscExtension: 'Amaravati School of Art, Lepakshi, Kuchipudi, Kondapalli toys & AP temple architecture.',
  },
  {
    id: 'gs1-geography-monsoon',
    exam: 'BOTH',
    paper: 'GS-I',
    subject: 'Geography',
    title: 'Monsoon, Cyclones, Rivers & Geophysical Phenomena',
    keywords: ['monsoon', 'cyclone', 'earthquake', 'el nino', 'bay of bengal', 'river', 'dam'],
    appscExtension: 'Godavari, Krishna, Pennar basins, Polavaram project & AP coastal cyclone vulnerability.',
  },
  // GS-II
  {
    id: 'gs2-polity-federalism',
    exam: 'BOTH',
    paper: 'GS-II',
    subject: 'Indian Polity',
    title: 'Federalism, Centre-State Relations, Governor & Finance Commission',
    keywords: ['federalism', 'governor', 'article 280', 'finance commission', 'centre-state', 'inter-state'],
    appscExtension: 'AP Reorganisation Act 2014, Special Category Status debate & 16th Finance Commission devolution to AP.',
  },
  {
    id: 'gs2-polity-rights-judiciary',
    exam: 'UPSC',
    paper: 'GS-II',
    subject: 'Indian Polity',
    title: 'Fundamental Rights, DPSPs, Supreme Court & Judicial Review',
    keywords: ['supreme court', 'fundamental rights', 'dpsp', 'article 21', 'article 32', 'constitution bench', 'judiciary'],
  },
  {
    id: 'gs2-polity-parliament',
    exam: 'UPSC',
    paper: 'GS-II',
    subject: 'Indian Polity',
    title: 'Parliament, State Legislatures, Bills & Anti-Defection',
    keywords: ['parliament', 'lok sabha', 'rajya sabha', 'money bill', 'ordinance', 'speaker', 'anti-defection'],
  },
  {
    id: 'gs2-governance-transparency',
    exam: 'BOTH',
    paper: 'GS-II',
    subject: 'Governance',
    title: 'E-Governance, RTI, Citizen Charters, CAG & Accountability',
    keywords: ['rti', 'e-governance', 'cag', 'citizen charter', 'accountability', 'lokpal', 'transparency'],
    appscExtension: 'AP Grama/Ward Sachivalayam digital service delivery & state social audit mechanisms.',
  },
  {
    id: 'gs2-ir-neighbourhood',
    exam: 'UPSC',
    paper: 'GS-II',
    subject: 'International Relations',
    title: 'India & Neighbourhood, Quad, BRICS, UN & Indo-Pacific',
    keywords: ['bilateral', 'quad', 'brics', 'g20', 'asean', 'united nations', 'indo-pacific', 'mea', 'foreign policy'],
  },
  // GS-III
  {
    id: 'gs3-economy-monetary',
    exam: 'UPSC',
    paper: 'GS-III',
    subject: 'Indian Economy',
    title: 'RBI Monetary Policy, Inflation, Repo Rate & Banking',
    keywords: ['rbi', 'monetary policy', 'repo rate', 'inflation', 'crr', 'slr', 'banking', 'npa'],
  },
  {
    id: 'gs3-economy-digital-fiscal',
    exam: 'BOTH',
    paper: 'GS-III',
    subject: 'Indian Economy',
    title: 'Fiscal Policy, Budget, GST, UPI & Digital Public Infrastructure',
    keywords: ['union budget', 'fiscal deficit', 'gst', 'upi', 'digital banking', 'sebi', 'gdp', 'fdi'],
    appscExtension: 'AP State Budget, FRBM limits, Visakhapatnam-Chennai Industrial Corridor & port-led growth.',
  },
  {
    id: 'gs3-agriculture-msp',
    exam: 'BOTH',
    paper: 'GS-III',
    subject: 'Agriculture',
    title: 'Cropping Patterns, MSP, e-NAM, Food Processing & Irrigation',
    keywords: ['msp', 'agriculture', 'kharif', 'rabi', 'nabard', 'icar', 'irrigation', 'food processing'],
    appscExtension: 'AP Zero-Budget Natural Farming (APCNF), Rayalaseema horticulture & aquaculture exports.',
  },
  {
    id: 'gs3-environment-climate',
    exam: 'BOTH',
    paper: 'GS-III',
    subject: 'Environment',
    title: 'Climate Change, COP, Ramsar Wetlands, Biodiversity & Green Energy',
    keywords: ['climate change', 'cop29', 'cop30', 'ramsar', 'wetland', 'biodiversity', 'green hydrogen', 'net zero', 'moefcc'],
    appscExtension: 'Kolleru Lake, Pulicat Lake, Coringa Mangroves & Eastern Ghats biodiversity conservation.',
  },
  {
    id: 'gs3-scitech-space-ai',
    exam: 'BOTH',
    paper: 'GS-III',
    subject: 'Science & Technology',
    title: 'ISRO Space Missions, AI Governance, Semiconductors & Cyber Security',
    keywords: ['isro', 'satellite', 'artificial intelligence', 'semiconductor', 'quantum', 'cybersecurity', 'drdo'],
    appscExtension: 'Satish Dhawan Space Centre (Sriharikota) & Tirupati/Visakhapatnam IT-electronics hubs.',
  },
  // GS-IV
  {
    id: 'gs4-ethics-probity',
    exam: 'UPSC',
    paper: 'GS-IV',
    subject: 'Ethics',
    title: 'Emotional Intelligence, Foundational Civil Service Values & Probity',
    keywords: ['ethics', 'integrity', 'public probity', 'compassion', 'objectivity', 'conflict of interest', 'second arc'],
  },
  // APPSC Dedicated
  {
    id: 'appsc-ap-history',
    exam: 'APPSC',
    paper: 'GS-I',
    subject: 'AP History & Culture',
    title: 'Satavahanas, Ikshvakus, Vijayanagara, Freedom Movement in Andhra & Bifurcation',
    keywords: ['satavahana', 'vijayanagara', 'andhra', 'amaravati', 'visalandhra', 'sriramulu', 'bifurcation'],
  },
];

function matchesWholeWord(haystack: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
}

export function matchSyllabusNodes(text: string, maxMatches = 3): SyllabusNode[] {
  const scored = OFFICIAL_SYLLABUS.map((node) => {
    const hits = node.keywords.filter((kw) => matchesWholeWord(text, kw)).length;
    return { node, hits };
  })
    .filter((entry) => entry.hits > 0)
    .sort((a, b) => b.hits - a.hits);

  return scored.slice(0, maxMatches).map((s) => s.node);
}
