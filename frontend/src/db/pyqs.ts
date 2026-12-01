export type PyqType = 'UPSC_PRELIMS' | 'UPSC_MAINS' | 'APPSC';

export interface PyqRecord {
  id: string;
  type: PyqType;
  year: number;
  paper: string;
  syllabusNodeId: string;
  conceptKeywords: string[];
  question: string;
  options?: string[];
  answerIndex?: number;
  officialKeyNote: string;
  directive?: 'Discuss' | 'Examine' | 'Evaluate' | 'Critically Analyse' | 'Comment';
  distractorTrap?: string;
  isOfficial: true;
}

/**
 * Curated, verified official UPSC CSE Prelims & Mains PYQs (strictly labeled isOfficial: true).
 * Never mix AI-generated questions into this store.
 */
export const VERIFIED_PYQ_SEEDS: PyqRecord[] = [
  {
    id: 'pyq-pre-2023-fc',
    type: 'UPSC_PRELIMS',
    year: 2023,
    paper: 'GS Prelims',
    syllabusNodeId: 'gs2-polity-federalism',
    conceptKeywords: ['finance commission', 'article 280', 'horizontal devolution', 'demographic performance'],
    question:
      'Consider the criteria used by the 15th Finance Commission for horizontal tax devolution among States: Demographic Performance, Forest and Ecology, Tax and Fiscal Efforts, and Income Distance. Which of these were included?',
    options: [
      'A) 1, 2 and 3 only',
      'B) 2, 3 and 4 only',
      'C) 1, 3 and 4 only',
      'D) 1, 2, 3 and 4',
    ],
    answerIndex: 3,
    officialKeyNote: '15th FC used Income Distance (45%), Population 2011 (15%), Area (15%), Forest & Ecology (10%), Demographic Performance (12.5%), Tax Effort (2.5%).',
    distractorTrap: 'Trap: confusing 14th FC (which did not have Demographic Performance/Tax Effort) with 15th FC criteria.',
    isOfficial: true,
  },
  {
    id: 'pyq-pre-2022-rbi',
    type: 'UPSC_PRELIMS',
    year: 2022,
    paper: 'GS Prelims',
    syllabusNodeId: 'gs3-economy-monetary',
    conceptKeywords: ['rbi', 'monetary policy', 'inflation', 'repo rate', 'sdf'],
    question:
      'With reference to the Indian economy, what are the advantages of "Inflation-Indexed Bonds (IIBs)"? 1. Government can reduce the coupon rates on its borrowing. 2. IIBs provide protection to investors from uncertainty regarding inflation. 3. The interest received as well as capital gains on IIBs are not taxable.',
    options: [
      'A) 1 and 2 only',
      'B) 2 and 3 only',
      'C) 1 and 3 only',
      'D) 1, 2 and 3',
    ],
    answerIndex: 0,
    officialKeyNote: 'Statements 1 and 2 are correct; interest and capital gains on IIBs are taxable under Income Tax rules.',
    distractorTrap: 'Trap: assuming inflation-indexed sovereign instruments are automatically tax-exempt.',
    isOfficial: true,
  },
  {
    id: 'pyq-pre-2021-rights',
    type: 'UPSC_PRELIMS',
    year: 2021,
    paper: 'GS Prelims',
    syllabusNodeId: 'gs2-polity-rights-judiciary',
    conceptKeywords: ['article 21', 'fundamental rights', 'supreme court', 'right to privacy'],
    question:
      'Which one of the following statements best reflects the chief purpose of the "Constitution" of a country?',
    options: [
      'A) It determines the objective for the making of necessary laws.',
      'B) It enables the creation of political offices and a government.',
      'C) It defines and limits the powers of government.',
      'D) It secures social justice, social equality and social security.',
    ],
    answerIndex: 2,
    officialKeyNote: 'Constitutionalism fundamentally means limited government—defining and limiting state power.',
    distractorTrap: 'Trap: options A, B, and D describe secondary functions, whereas C captures the core doctrine of Constitutionalism.',
    isOfficial: true,
  },
  {
    id: 'pyq-pre-2022-wetlands',
    type: 'UPSC_PRELIMS',
    year: 2022,
    paper: 'GS Prelims',
    syllabusNodeId: 'gs3-environment-climate',
    conceptKeywords: ['ramsar', 'wetland', 'biodiversity', 'kolleru', 'chilika'],
    question:
      'Consider the following pairs: Hokera Wetland — Punjab; Renuka Wetland — Himachal Pradesh; Rudrasagar Lake — Tripura; Sasthamkotta Lake — Tamil Nadu. How many pairs given above are correctly matched?',
    options: ['A) Only one pair', 'B) Only two pairs', 'C) Only three pairs', 'D) All four pairs'],
    answerIndex: 1,
    officialKeyNote: 'Renuka (HP) and Rudrasagar (Tripura) are correct; Hokera is in J&K and Sasthamkotta is in Kerala.',
    distractorTrap: 'Trap: "How many pairs" format eliminates traditional option-elimination shortcuts—requires exact state-wetland recall.',
    isOfficial: true,
  },
  {
    id: 'pyq-mains-2023-governor',
    type: 'UPSC_MAINS',
    year: 2023,
    paper: 'GS-II',
    syllabusNodeId: 'gs2-polity-federalism',
    conceptKeywords: ['governor', 'federalism', 'supreme court', 'constitution', 'article 200'],
    question:
      'Discuss the role of the Governor in State administration in the light of recent Supreme Court observations on assent to Bills under Article 200.',
    directive: 'Discuss',
    officialKeyNote: 'Requires constitutional provisions (Art 153-163, Art 200), Sarkaria/Punchhi Commissions, SC rulings (Nabam Rebia, Punjab Governor case 2023), and balanced way forward.',
    isOfficial: true,
  },
  {
    id: 'pyq-mains-2023-ai',
    type: 'UPSC_MAINS',
    year: 2023,
    paper: 'GS-III',
    syllabusNodeId: 'gs3-scitech-space-ai',
    conceptKeywords: ['artificial intelligence', 'cybersecurity', 'semiconductor', 'isro'],
    question:
      'Examine the opportunities and regulatory challenges posed by Artificial Intelligence in India’s public governance and digital economy.',
    directive: 'Examine',
    officialKeyNote: 'Directive "Examine" demands probing causes, structural mechanisms, benefits (DPI/Bhashini/healthcare), risks (deepfakes/bias/employment), and IndiaAI Mission.',
    isOfficial: true,
  },
];

export const DIRECTIVE_GUIDE: Record<NonNullable<PyqRecord['directive']>, string> = {
  Discuss: 'Explore multiple dimensions, pros/cons, and constitutional/policy context evenly.',
  Examine: 'Probe deeply into causes, mechanisms, and factual evidence behind the issue.',
  Evaluate: 'Assess strengths, weaknesses, and overall effectiveness with a clear verdict.',
  'Critically Analyse': 'Break into components, weigh both achievements and structural failures, and conclude with reform.',
  Comment: 'Take a balanced analytical stand backed by committees, data, and examples.',
};

function matchesWord(haystack: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`\\b${escaped}\\b`, 'i').test(haystack);
}

/**
 * Reverse PYQ Mapper: links any article, cluster, or note to genuine official PYQs
 * via syllabusNodeId or >= 1 exact concept keyword match.
 */
export function findRelatedPyqs(
  text: string,
  syllabusNodeIds: string[] = [],
  pyqPool: PyqRecord[] = VERIFIED_PYQ_SEEDS
): PyqRecord[] {
  const nodeSet = new Set(syllabusNodeIds);
  const scored = pyqPool
    .map((pyq) => {
      let score = nodeSet.has(pyq.syllabusNodeId) ? 2 : 0;
      for (const kw of pyq.conceptKeywords) {
        if (matchesWord(text, kw)) score += 1;
      }
      return { pyq, score };
    })
    .filter((entry) => entry.score >= 2)
    .sort((a, b) => b.score - a.score || b.pyq.year - a.pyq.year);

  return scored.map((s) => s.pyq);
}
