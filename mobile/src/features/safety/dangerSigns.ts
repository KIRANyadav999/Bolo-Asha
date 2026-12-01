/**
 * Controlled vocabulary of symptoms / danger signs used by the visit form, the local
 * extractor and the clinical safety engine. Labels live in i18n (`symptoms.<CODE>`).
 *
 * `keywords` are used ONLY by the deterministic local extractor to suggest symptoms from a
 * transcript. Every suggestion must be confirmed by the worker. Keyword lists cover English,
 * Hindi and Telugu (native script + common romanised forms) and need field validation.
 */
import type { PatientCategory } from '@/domain/types';

export interface DangerSignDef {
  code: string;
  groups: Array<PatientCategory | 'ANY'>;
  keywords: { en: string[]; hi: string[]; te: string[] };
}

export const DANGER_SIGNS: DangerSignDef[] = [
  // ---- Pregnancy ----
  { code: 'VAGINAL_BLEEDING', groups: ['PREGNANT'], keywords: { en: ['bleeding', 'blood loss'], hi: ['रक्तस्राव', 'खून आ', 'खून जा', 'khoon aa', 'bleeding'], te: ['రక్తస్రావం', 'రక్తం పడ', 'బ్లీడింగ్'] } },
  { code: 'SEVERE_HEADACHE', groups: ['PREGNANT', 'ANY'], keywords: { en: ['headache', 'head ache'], hi: ['सिरदर्द', 'सिर दर्द', 'सर दर्द', 'sir dard', 'sar dard'], te: ['తలనొప్పి', 'తల నొప్పి', 'tala noppi'] } },
  { code: 'BLURRED_VISION', groups: ['PREGNANT'], keywords: { en: ['blurred vision', 'blurry vision', 'blurring of vision'], hi: ['धुंधला', 'dhundhla'], te: ['మసకగా', 'చూపు మసక'] } },
  { code: 'CONVULSIONS', groups: ['ANY'], keywords: { en: ['convulsion', 'fits', 'seizure'], hi: ['दौरा', 'झटके', 'daura', 'jhatke'], te: ['ఫిట్స్', 'మూర్ఛ', 'fits'] } },
  { code: 'SEVERE_ABDOMINAL_PAIN', groups: ['PREGNANT', 'ANY'], keywords: { en: ['abdominal pain', 'stomach pain', 'belly pain', 'pain in abdomen'], hi: ['पेट दर्द', 'पेट में दर्द', 'pet dard', 'pet me dard'], te: ['కడుపు నొప్పి', 'కడుపునొప్పి', 'kadupu noppi'] } },
  { code: 'FEVER', groups: ['ANY'], keywords: { en: ['fever'], hi: ['बुखार', 'bukhar', 'bukhaar'], te: ['జ్వరం', 'jwaram'] } },
  { code: 'REDUCED_FETAL_MOVEMENT', groups: ['PREGNANT'], keywords: { en: ['reduced fetal movement', 'baby not moving', 'less movement', 'baby movement less'], hi: ['बच्चा नहीं हिल', 'हलचल कम', 'halchal kam'], te: ['బిడ్డ కదలిక తగ్గ', 'కదలికలు తగ్గ', 'బిడ్డ కదలడం లేదు'] } },
  { code: 'LEAKING_FLUID', groups: ['PREGNANT'], keywords: { en: ['leaking water', 'water broke', 'leaking fluid'], hi: ['पानी गिर', 'पानी आ रहा', 'pani gir'], te: ['నీరు కారు', 'ఉమ్మనీరు'] } },
  { code: 'SWELLING_FACE_HANDS', groups: ['PREGNANT'], keywords: { en: ['swelling', 'swollen'], hi: ['सूजन', 'sujan', 'soojan'], te: ['వాపు', 'vapu'] } },
  { code: 'BREATHLESSNESS', groups: ['ANY'], keywords: { en: ['breathless', 'difficulty breathing', 'shortness of breath'], hi: ['सांस फूल', 'सांस लेने में तकलीफ', 'saans phool'], te: ['ఆయాసం', 'శ్వాస తీసుకోవడం కష్టం', 'ayasam'] } },
  // ---- Newborn ----
  { code: 'NB_NOT_FEEDING', groups: ['NEWBORN'], keywords: { en: ['not feeding', 'not breastfeeding', 'not sucking', 'unable to feed'], hi: ['दूध नहीं पी', 'doodh nahi', 'दूध नहीं पीता'], te: ['పాలు తాగడం లేదు', 'పాలు తాగట్లేదు'] } },
  { code: 'NB_FAST_BREATHING', groups: ['NEWBORN'], keywords: { en: ['fast breathing', 'breathing fast'], hi: ['तेज सांस', 'tez saans'], te: ['వేగంగా శ్వాస', 'ఆయాసపడుతోంది'] } },
  { code: 'NB_CHEST_INDRAWING', groups: ['NEWBORN'], keywords: { en: ['chest indrawing', 'chest in-drawing'], hi: ['पसली चलना', 'पसली धंस'], te: ['ఛాతీ లోపలికి'] } },
  { code: 'NB_LETHARGIC', groups: ['NEWBORN'], keywords: { en: ['lethargic', 'unconscious', 'floppy'], hi: ['सुस्त', 'बेहोश', 'sust'], te: ['స్పృహ లేదు', 'చలనం లేదు'] } },
  { code: 'NB_YELLOW_PALMS_SOLES', groups: ['NEWBORN'], keywords: { en: ['yellow palms', 'yellow soles'], hi: ['हथेली पीली', 'तलवे पीले'], te: ['అరచేతులు పసుపు', 'అరికాళ్ళు పసుపు'] } },
  // ---- TB ----
  { code: 'COUGH', groups: ['ANY'], keywords: { en: ['cough'], hi: ['खांसी', 'खाँसी', 'khansi', 'khaansi'], te: ['దగ్గు', 'daggu'] } },
  { code: 'COUGH_2_WEEKS', groups: ['ANY'], keywords: { en: [], hi: [], te: [] } }, // derived from COUGH + duration
  { code: 'BLOOD_IN_SPUTUM', groups: ['ANY'], keywords: { en: ['blood in sputum', 'coughing blood', 'blood in cough'], hi: ['बलगम में खून', 'खांसी में खून', 'balgam me khoon'], te: ['కఫంలో రక్తం', 'దగ్గులో రక్తం'] } },
  { code: 'WEIGHT_LOSS', groups: ['ANY'], keywords: { en: ['weight loss', 'losing weight', 'lost weight'], hi: ['वजन कम', 'वज़न कम', 'vajan kam'], te: ['బరువు తగ్గ'] } },
  { code: 'NIGHT_SWEATS', groups: ['ANY'], keywords: { en: ['night sweats', 'sweating at night'], hi: ['रात को पसीना', 'रात में पसीना'], te: ['రాత్రి చెమట'] } },
  { code: 'TB_MISSED_DOSES', groups: ['TB'], keywords: { en: ['missed dose', 'missed doses', 'not taking medicine', 'stopped medicine'], hi: ['दवा नहीं ली', 'दवा छोड़', 'dawa nahi li'], te: ['మందులు వేసుకోవడం లేదు', 'మాత్రలు మానేసింది', 'మందులు మానేశా'] } },
];

export const DANGER_SIGN_CODES = DANGER_SIGNS.map((d) => d.code);

export function symptomsForCategory(category: PatientCategory): DangerSignDef[] {
  return DANGER_SIGNS.filter(
    (d) => d.code !== 'COUGH_2_WEEKS' && (d.groups.includes(category) || d.groups.includes('ANY')),
  );
}
