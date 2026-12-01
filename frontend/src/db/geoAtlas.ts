export interface GeoLocation {
  id: string;
  name: string;
  category: 'Indian River & Project' | 'Wetland & Biosphere' | 'Global Chokepoint' | 'Andhra Pradesh';
  region: string;
  keywords: string[];
  upscSignificance: string;
  quizPrompt: string;
  quizOptions: string[];
  answerIndex: number;
}

export const GEO_ATLAS: GeoLocation[] = [
  {
    id: 'geo-hormuz',
    name: 'Strait of Hormuz',
    category: 'Global Chokepoint',
    region: 'West Asia (Persian Gulf — Gulf of Oman)',
    keywords: ['hormuz', 'persian gulf', 'iran', 'oman', 'west asia'],
    upscSignificance: 'Connects Persian Gulf to Gulf of Oman/Arabian Sea; ~20% of global petroleum liquids transit here.',
    quizPrompt: 'Which two water bodies are connected by the Strait of Hormuz?',
    quizOptions: [
      'A) Red Sea and Gulf of Aden',
      'B) Persian Gulf and Gulf of Oman',
      'C) Black Sea and Sea of Marmara',
      'D) Mediterranean Sea and Red Sea',
    ],
    answerIndex: 1,
  },
  {
    id: 'geo-babelmandeb',
    name: 'Bab-el-Mandeb Strait',
    category: 'Global Chokepoint',
    region: 'Horn of Africa — Arabian Peninsula',
    keywords: ['bab-el-mandeb', 'red sea', 'aden', 'yemen', 'djibouti', 'houthi'],
    upscSignificance: 'Connects Red Sea to Gulf of Aden (Indian Ocean); critical for India-Europe Suez trade route.',
    quizPrompt: 'Bab-el-Mandeb separates Yemen from which African nations?',
    quizOptions: [
      'A) Egypt and Sudan',
      'B) Djibouti and Eritrea',
      'C) Kenya and Tanzania',
      'D) Morocco and Algeria',
    ],
    answerIndex: 1,
  },
  {
    id: 'geo-godavari-polavaram',
    name: 'Godavari Basin & Polavaram Project',
    category: 'Andhra Pradesh',
    region: 'Andhra Pradesh / Telangana / Maharashtra',
    keywords: ['godavari', 'polavaram', 'coringa', 'papikonda'],
    upscSignificance: 'Largest peninsular river (Dakshin Ganga); Polavaram is a National Project linking Godavari-Krishna.',
    quizPrompt: 'Which mangrove wildlife sanctuary lies at the Godavari estuary in Andhra Pradesh?',
    quizOptions: ['A) Bhitarkanika', 'B) Coringa', 'C) Pichavaram', 'D) Sundarbans'],
    answerIndex: 1,
  },
  {
    id: 'geo-kolleru-pulicat',
    name: 'Kolleru & Pulicat Lakes',
    category: 'Wetland & Biosphere',
    region: 'Andhra Pradesh Coast',
    keywords: ['kolleru', 'pulicat', 'sriharikota', 'wetland', 'ramsar'],
    upscSignificance: 'Kolleru is a freshwater Ramsar lake between Krishna-Godavari deltas; Pulicat is a brackish lagoon bordering Sriharikota.',
    quizPrompt: 'Which barrier island separates Pulicat Lake from the Bay of Bengal?',
    quizOptions: ['A) Wheeler Island', 'B) Sriharikota', 'C) Sagar Island', 'D) Pamban Island'],
    answerIndex: 1,
  },
];

export function matchGeoLocations(text: string): GeoLocation[] {
  return GEO_ATLAS.filter((loc) =>
    loc.keywords.some((kw) => {
      const escaped = kw.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return new RegExp(`\\b${escaped}\\b`, 'i').test(text);
    })
  );
}

export interface StudyAllocation {
  totalHours: number;
  staticMinutes: number;
  pyqMcqMinutes: number;
  activeRecallMinutes: number;
  mainsWritingMinutes: number;
  currentAffairsMinutes: number;
}

export function computeDailyAllocation(hours: number): StudyAllocation {
  const totalMin = Math.max(60, Math.round(hours * 60));
  return {
    totalHours: hours,
    staticMinutes: Math.round(totalMin * 0.35),
    pyqMcqMinutes: Math.round(totalMin * 0.25),
    activeRecallMinutes: Math.round(totalMin * 0.15),
    mainsWritingMinutes: Math.round(totalMin * 0.15),
    currentAffairsMinutes: Math.round(totalMin * 0.1),
  };
}
