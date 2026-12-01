/**
 * Referral instruction texts, kept separate from UI translations because they are clinical
 * content with their own review workflow.
 *
 * reviewStatus:
 *  - 'source_paraphrase'  English paraphrase of the cited guidance; needs clinical sign-off.
 *  - 'draft_unreviewed'   Draft translation written by the development team. It is shown with a
 *                         visible "translation not clinically reviewed" label NEXT TO the English text.
 *  - 'approved'           Reviewed by a qualified clinician + professional translator.
 *
 * Languages without an entry fall back to English with a "translation pending" label.
 * Do NOT fill other languages with machine translation.
 */
export type InstructionReviewStatus = 'source_paraphrase' | 'draft_unreviewed' | 'approved';

export interface InstructionText {
  text: string;
  reviewStatus: InstructionReviewStatus;
}

export const ASSESSMENT_DISCLAIMER: Record<string, InstructionText> = {
  en: { text: 'This app does not diagnose. A qualified healthcare professional must assess the patient.', reviewStatus: 'source_paraphrase' },
  hi: { text: 'यह ऐप निदान नहीं करता। मरीज़ की जाँच किसी योग्य स्वास्थ्य कर्मी से ज़रूर करवाएँ।', reviewStatus: 'draft_unreviewed' },
  te: { text: 'ఈ యాప్ వ్యాధి నిర్ధారణ చేయదు. రోగిని తప్పనిసరిగా అర్హత ఉన్న ఆరోగ్య నిపుణులు పరీక్షించాలి.', reviewStatus: 'draft_unreviewed' },
};

export const INSTRUCTIONS: Record<string, Record<string, InstructionText>> = {
  REFER_URGENT_FRU: {
    en: { text: 'Danger sign found. Arrange transport and take the woman to the nearest First Referral Unit (FRU) or 24x7 PHC immediately. Call 108/102 ambulance if needed. Inform the ANM.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'खतरे का लक्षण मिला है। तुरंत वाहन की व्यवस्था करें और महिला को नज़दीकी FRU या 24x7 PHC ले जाएँ। ज़रूरत हो तो 108/102 एम्बुलेंस बुलाएँ। ANM को सूचित करें।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'ప్రమాద సంకేతం కనిపించింది. వెంటనే వాహనం ఏర్పాటు చేసి మహిళను దగ్గరలోని FRU లేదా 24x7 PHC కి తీసుకెళ్ళండి. అవసరమైతే 108/102 అంబులెన్స్ కి కాల్ చేయండి. ANM కి తెలియజేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  REFER_PHC_SAME_DAY: {
    en: { text: 'Refer to the PHC / Medical Officer today. Do not wait for the next routine visit. Inform the ANM.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'आज ही PHC / मेडिकल ऑफिसर के पास रेफर करें। अगली नियमित विज़िट का इंतज़ार न करें। ANM को सूचित करें।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'ఈరోజే PHC / మెడికల్ ఆఫీసర్ వద్దకు రిఫర్ చేయండి. తదుపరి సాధారణ సందర్శన వరకు ఆగవద్దు. ANM కి తెలియజేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  REFER_PHC_ROUTINE: {
    en: { text: 'Refer to the PHC / ANM for assessment and treatment at the earliest. Record the follow-up date.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'जल्द से जल्द जाँच और इलाज के लिए PHC / ANM के पास रेफर करें। फॉलो-अप की तारीख दर्ज करें।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'వీలైనంత త్వరగా పరీక్ష మరియు చికిత్స కోసం PHC / ANM వద్దకు రిఫర్ చేయండి. ఫాలో-అప్ తేదీ నమోదు చేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  CHECK_BP_AND_REFER: {
    en: { text: 'Swelling reported. Make sure blood pressure is measured today (by you or the ANM). Refer to the PHC if BP is raised or any other danger sign is present.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'सूजन बताई गई है। आज ही रक्तचाप नपवाएँ (आप या ANM)। BP बढ़ा हो या कोई और खतरे का लक्षण हो तो PHC रेफर करें।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'వాపు ఉన్నట్లు చెప్పారు. ఈరోజే రక్తపోటు కొలిపించండి (మీరు లేదా ANM). BP ఎక్కువగా ఉంటే లేదా ఇతర ప్రమాద సంకేతం ఉంటే PHC కి రిఫర్ చేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  REFER_NEWBORN_URGENT: {
    en: { text: 'Newborn danger sign found. Keep the baby warm, continue breastfeeding if the baby can feed, and take the baby to the nearest SNCU / FRU / PHC immediately. Call 108/102 if needed.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'नवजात में खतरे का लक्षण मिला है। बच्चे को गर्म रखें, अगर पी सके तो स्तनपान जारी रखें, और तुरंत नज़दीकी SNCU / FRU / PHC ले जाएँ। ज़रूरत हो तो 108/102 बुलाएँ।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'నవజాత శిశువులో ప్రమాద సంకేతం కనిపించింది. బిడ్డను వెచ్చగా ఉంచండి, తాగగలిగితే తల్లిపాలు కొనసాగించండి, వెంటనే దగ్గరలోని SNCU / FRU / PHC కి తీసుకెళ్ళండి. అవసరమైతే 108/102 కి కాల్ చేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  REFER_TB_TEST: {
    en: { text: 'Possible TB symptoms reported. Refer to the nearest health facility for sputum testing (presumptive TB). Inform the ANM / TB supervisor.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'टीबी के संभावित लक्षण बताए गए हैं। बलगम जाँच के लिए नज़दीकी स्वास्थ्य केंद्र रेफर करें। ANM / टीबी सुपरवाइज़र को सूचित करें।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'TB లక్షణాలు ఉండవచ్చు. కఫం పరీక్ష కోసం దగ్గరలోని ఆరోగ్య కేంద్రానికి రిఫర్ చేయండి. ANM / TB సూపర్వైజర్ కి తెలియజేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  ESCALATE_TB_ADHERENCE: {
    en: { text: 'Missed TB treatment doses reported. Inform the TB treatment supporter / Senior Treatment Supervisor within 24 hours.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'टीबी की दवा की खुराक छूटी है। 24 घंटे के अंदर टीबी ट्रीटमेंट सपोर्टर / सीनियर ट्रीटमेंट सुपरवाइज़र को सूचित करें।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'TB మందుల మోతాదులు తప్పిపోయాయి. 24 గంటల్లోపు TB ట్రీట్మెంట్ సపోర్టర్ / సీనియర్ ట్రీట్మెంట్ సూపర్వైజర్ కి తెలియజేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  ESCALATE_TB_REVIEW: {
    en: { text: 'Patient on TB treatment reports worsening symptoms. Arrange a review by the Medical Officer.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'टीबी का इलाज ले रहे मरीज़ के लक्षण बढ़ रहे हैं। मेडिकल ऑफिसर से जाँच करवाएँ।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'TB చికిత్స పొందుతున్న రోగి లక్షణాలు పెరుగుతున్నాయి. మెడికల్ ఆఫీసర్ తో పరీక్ష ఏర్పాటు చేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  REFER_URGENT_GENERAL: {
    en: { text: 'Danger sign found. Take the patient to the nearest 24x7 health facility immediately. Call 108 if needed.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'खतरे का लक्षण मिला है। मरीज़ को तुरंत नज़दीकी 24x7 स्वास्थ्य केंद्र ले जाएँ। ज़रूरत हो तो 108 बुलाएँ।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'ప్రమాద సంకేతం కనిపించింది. రోగిని వెంటనే దగ్గరలోని 24x7 ఆరోగ్య కేంద్రానికి తీసుకెళ్ళండి. అవసరమైతే 108 కి కాల్ చేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  MEASURE_BP: {
    en: { text: 'Blood pressure was not recorded. A missing reading is not a normal reading — arrange BP measurement (ANM / VHSND / PHC).', reviewStatus: 'source_paraphrase' },
    hi: { text: 'रक्तचाप दर्ज नहीं हुआ। रीडिंग न होने का मतलब सामान्य नहीं है — BP नपवाने की व्यवस्था करें (ANM / VHSND / PHC)।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'రక్తపోటు నమోదు కాలేదు. రీడింగ్ లేకపోవడం సాధారణం అని కాదు — BP కొలిపించే ఏర్పాటు చేయండి (ANM / VHSND / PHC).', reviewStatus: 'draft_unreviewed' },
  },
  MEASURE_TEMPERATURE: {
    en: { text: 'Newborn temperature was not recorded. Check temperature (or feel for cold / hot body) and record it.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'नवजात का तापमान दर्ज नहीं हुआ। तापमान जाँचें (या शरीर ठंडा / गरम है देखें) और दर्ज करें।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'నవజాత శిశువు ఉష్ణోగ్రత నమోదు కాలేదు. ఉష్ణోగ్రత చూసి (లేదా శరీరం చల్లగా / వేడిగా ఉందో చూసి) నమోదు చేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  MEASURE_WEIGHT: {
    en: { text: 'Weight was not recorded for this TB patient. Record weight at the next opportunity.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'इस टीबी मरीज़ का वज़न दर्ज नहीं हुआ। अगली बार वज़न ज़रूर दर्ज करें।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'ఈ TB రోగి బరువు నమోదు కాలేదు. తదుపరి అవకాశంలో బరువు నమోదు చేయండి.', reviewStatus: 'draft_unreviewed' },
  },
  VERIFY_MEASUREMENT: {
    en: { text: 'This value came from voice and is not yet confirmed. Re-check the measurement and confirm it. The alert stays active until reviewed.', reviewStatus: 'source_paraphrase' },
    hi: { text: 'यह मान आवाज़ से लिया गया है और अभी पुष्टि नहीं हुई है। माप दोबारा जाँचें और पुष्टि करें। समीक्षा तक अलर्ट बना रहेगा।', reviewStatus: 'draft_unreviewed' },
    te: { text: 'ఈ విలువ వాయిస్ నుండి తీసుకోబడింది, ఇంకా నిర్ధారించలేదు. కొలతను మళ్ళీ చూసి నిర్ధారించండి. సమీక్షించే వరకు హెచ్చరిక ఉంటుంది.', reviewStatus: 'draft_unreviewed' },
  },
};

export interface ResolvedInstruction {
  text: string;
  englishText: string;
  language: string;
  reviewStatus: InstructionReviewStatus;
  /** true when the requested language has no text and English is shown instead */
  isFallback: boolean;
}

export function resolveInstruction(key: string, language: string): ResolvedInstruction {
  const table = key === 'DISCLAIMER' ? ASSESSMENT_DISCLAIMER : INSTRUCTIONS[key];
  const en = table?.en ?? { text: key, reviewStatus: 'source_paraphrase' as const };
  const local = table?.[language];
  if (local) {
    return { text: local.text, englishText: en.text, language, reviewStatus: local.reviewStatus, isFallback: false };
  }
  return { text: en.text, englishText: en.text, language: 'en', reviewStatus: en.reviewStatus, isFallback: language !== 'en' };
}
