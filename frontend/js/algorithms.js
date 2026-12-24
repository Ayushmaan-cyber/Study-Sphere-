/* ==========================================================================
   StudySphere Pure JS Algorithms (No AI / No External APIs)
   1. Extractive Topic Summarizer
   2. Rule & Frequency-Based Quiz Generator
   ========================================================================== */

(function (global) {
  'use strict';

  const STOP_WORDS = new Set([
    'a', 'about', 'above', 'after', 'again', 'against', 'all', 'also', 'am', 'an', 'and', 'any',
    'are', 'as', 'at', 'be', 'because', 'been', 'before', 'being', 'below', 'between', 'both',
    'but', 'by', 'can', 'could', 'did', 'do', 'does', 'doing', 'down', 'during', 'each', 'few',
    'for', 'from', 'further', 'had', 'has', 'have', 'having', 'he', 'her', 'here', 'hers',
    'herself', 'him', 'himself', 'his', 'how', 'however', 'i', 'if', 'in', 'into', 'is', 'it',
    'its', 'itself', 'just', 'many', 'may', 'me', 'might', 'more', 'most', 'must', 'my',
    'myself', 'no', 'nor', 'not', 'now', 'of', 'off', 'on', 'once', 'only', 'or', 'other',
    'our', 'ours', 'ourselves', 'out', 'over', 'own', 'same', 'she', 'should', 'since', 'so',
    'some', 'such', 'than', 'that', 'the', 'their', 'theirs', 'them', 'themselves', 'then',
    'there', 'these', 'they', 'this', 'those', 'through', 'to', 'too', 'under', 'until', 'up',
    'very', 'was', 'we', 'were', 'what', 'when', 'where', 'which', 'while', 'who', 'whom',
    'why', 'will', 'with', 'would', 'you', 'your', 'yours', 'yourself', 'yourselves'
  ]);

  const ABBREV_REGEX = /\b(Dr|Mr|Mrs|Ms|Prof|Sr|Jr|St|Fig|Eq|Vol|No|vs|etc|e\.g|i\.e)\./gi;

  function tokenizeSentences(text) {
    if (!text || typeof text !== 'string') return [];
    const cleaned = text.replace(/\s+/g, ' ').trim();
    if (!cleaned) return [];

    // Temporarily mask dots in abbreviations and decimals
    const masked = cleaned
      .replace(ABBREV_REGEX, (m) => m.replace(/\./g, '@@DOT@@'))
      .replace(/(\d)\.(\d)/g, '$1@@DOT@@$2');

    const parts = masked.split(/(?<=[.!?])\s+(?=[A-Z0-9"'(])/);
    return parts
      .map((s) => s.replace(/@@DOT@@/g, '.').trim())
      .filter((s) => s.length >= 15 && /[a-zA-Z]/.test(s));
  }

  function tokenizeWords(text) {
    const matches = text.toLowerCase().match(/[a-z0-9]+(?:-[a-z0-9]+)*/g);
    return matches || [];
  }

  function computeWordFrequencies(text) {
    const words = tokenizeWords(text);
    const freq = Object.create(null);
    let maxFreq = 0;

    for (const w of words) {
      if (w.length < 3 || STOP_WORDS.has(w) || /^\d+$/.test(w)) continue;
      freq[w] = (freq[w] || 0) + 1;
      if (freq[w] > maxFreq) maxFreq = freq[w];
    }

    const normalized = Object.create(null);
    if (maxFreq > 0) {
      for (const w of Object.keys(freq)) {
        normalized[w] = freq[w] / maxFreq;
      }
    }
    return { raw: freq, normalized };
  }

  function extractTopKeywords(rawFreq, limit = 8) {
    return Object.entries(rawFreq)
      .sort((a, b) => b[1] - a[1] || b[0].length - a[0].length)
      .slice(0, limit)
      .map(([word, count]) => ({ word, count }));
  }

  /**
   * Pure JS Extractive Summarization
   */
  function summarizeText(text, level = 'medium') {
    const sentences = tokenizeSentences(text);
    if (sentences.length < 3) {
      return {
        ok: false,
        reason: 'Please enter at least 3 clear sentences so the extractive summarizer can identify key points.'
      };
    }

    const { raw, normalized } = computeWordFrequencies(text);
    const keywords = extractTopKeywords(raw, 8);

    if (Object.keys(normalized).length < 3) {
      return {
        ok: false,
        reason: 'Not enough meaningful keywords found in the text. Try providing a more detailed paragraph.'
      };
    }

    const scored = sentences.map((sentence, index) => {
      const words = tokenizeWords(sentence);
      const contentWords = words.filter((w) => w.length >= 3 && !STOP_WORDS.has(w));
      if (!contentWords.length) {
        return { sentence, index, score: 0 };
      }

      let sumScore = 0;
      for (const w of contentWords) {
        sumScore += normalized[w] || 0;
      }

      // Normalize by word count dampened so very long run-ons don't dominate unfairly,
      // while tiny 3-word fragments aren't over-boosted.
      let score = sumScore / Math.pow(contentWords.length, 0.65);

      // Slight lead-sentence boost (topic introduction)
      if (index === 0) score *= 1.15;
      else if (index === sentences.length - 1) score *= 1.05;

      return { sentence, index, score };
    });

    const ratios = { short: 0.25, medium: 0.45, detailed: 0.65 };
    const ratio = ratios[level] || 0.45;
    let targetCount = Math.round(sentences.length * ratio);
    targetCount = Math.max(1, Math.min(sentences.length - 1, targetCount));
    if (level === 'short' && sentences.length >= 4) targetCount = Math.max(2, Math.min(targetCount, 3));

    const chosen = scored
      .slice()
      .sort((a, b) => b.score - a.score)
      .slice(0, targetCount)
      .sort((a, b) => a.index - b.index);

    const summary = chosen.map((c) => c.sentence).join(' ');
    const originalWords = tokenizeWords(text).length;
    const summaryWords = tokenizeWords(summary).length;
    const reductionPct = originalWords > 0
      ? Math.max(0, Math.round(((originalWords - summaryWords) / originalWords) * 100))
      : 0;

    return {
      ok: true,
      summary,
      keywords: keywords.map((k) => k.word),
      originalSentenceCount: sentences.length,
      summarySentenceCount: chosen.length,
      originalWords,
      summaryWords,
      reductionPct
    };
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function escapeRegex(str) {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  function extractSurfaceTerms(sentences, rawFreq) {
    // Map lowercase keyword -> list of exact surface appearances
    const termSurface = new Map();
    const sentenceTerms = sentences.map((sent) => {
      const tokens = sent.match(/\b[A-Za-z][A-Za-z0-9-]{3,}\b/g) || [];
      const uniqueInSent = [];
      const seen = new Set();

      tokens.forEach((tok, idx) => {
        const lower = tok.toLowerCase();
        if (STOP_WORDS.has(lower) || lower.length < 4) return;
        if (!seen.has(lower)) {
          seen.add(lower);
          const isCapitalizedMidSentence = idx > 0 && /^[A-Z]/.test(tok);
          const freq = rawFreq[lower] || 1;
          uniqueInSent.push({
            surface: tok,
            lower,
            freq,
            isProper: isCapitalizedMidSentence,
            length: tok.length
          });
        }
        if (!termSurface.has(lower)) termSurface.set(lower, tok);
      });
      return uniqueInSent;
    });

    return { termSurface, sentenceTerms };
  }

  function createFalseStatement(sentence, sentenceTermList, allTermsPool) {
    // Strategy 1: Swap an important keyword in the sentence with another distinct term from the text
    const candidates = sentenceTermList.filter((t) => t.length >= 4);
    for (const target of candidates) {
      const alt = allTermsPool.find(
        (p) =>
          p.lower !== target.lower &&
          !sentence.toLowerCase().includes(p.lower) &&
          Math.abs(p.length - target.length) <= 6
      );
      if (alt) {
        const rx = new RegExp('\\b' + escapeRegex(target.surface) + '\\b');
        const modified = sentence.replace(rx, alt.surface);
        if (modified !== sentence) {
          return {
            statement: modified,
            explanation: `False. The original text states: "${sentence}" (uses "${target.surface}", not "${alt.surface}").`
          };
        }
      }
    }

    // Strategy 2: Controlled factual verb/quantifier inversion
    const inversions = [
      [/\bincreases\b/i, 'decreases'],
      [/\bdecreases\b/i, 'increases'],
      [/\bhigher\b/i, 'lower'],
      [/\blower\b/i, 'higher'],
      [/\balways\b/i, 'never'],
      [/\bnever\b/i, 'always'],
      [/\bproduces\b/i, 'consumes'],
      [/\bis\b/, 'is not'],
      [/\bare\b/, 'are not']
    ];
    for (const [rx, rep] of inversions) {
      if (rx.test(sentence)) {
        const modified = sentence.replace(rx, rep);
        if (modified !== sentence) {
          return {
            statement: modified,
            explanation: `False. According to the study material: "${sentence}"`
          };
        }
      }
    }
    return null;
  }

  /**
   * Pure JS Quiz Generator (Fill-in-the-Blank MCQs + True/False)
   */
  function generateQuiz(text, options = {}) {
    const requestedCount = Math.max(1, Math.min(15, Number(options.count) || 5));
    const difficulty = options.difficulty || 'medium';

    const sentences = tokenizeSentences(text);
    const totalWords = tokenizeWords(text).length;

    if (sentences.length < 3 || totalWords < 35) {
      return {
        ok: false,
        reason: 'Insufficient study material. Please provide at least 3–4 informative sentences (around 40+ words) so reliable questions and distractors can be created.'
      };
    }

    const { raw } = computeWordFrequencies(text);
    const { termSurface, sentenceTerms } = extractSurfaceTerms(sentences, raw);

    // Build global pool of meaningful terms for distractors
    const allTermsPool = Array.from(termSurface.entries()).map(([lower, surface]) => ({
      lower,
      surface,
      freq: raw[lower] || 1,
      length: surface.length
    }));

    if (allTermsPool.length < 5) {
      return {
        ok: false,
        reason: 'Too few distinct domain terms were found in your text to create reliable multiple-choice distractors. Add more descriptive study content.'
      };
    }

    // Rank sentences according to difficulty
    const candidateIndices = sentences
      .map((s, idx) => ({
        idx,
        s,
        wordCount: tokenizeWords(s).length,
        terms: sentenceTerms[idx]
      }))
      .filter((item) => item.wordCount >= 6 && item.terms.length >= 1);

    if (candidateIndices.length < 2) {
      return {
        ok: false,
        reason: 'Not enough factual sentences with clear key terms were detected. Please paste complete, descriptive sentences.'
      };
    }

    const orderedCandidates = shuffleArray(candidateIndices).sort((a, b) => {
      if (difficulty === 'easy') return a.wordCount - b.wordCount;
      if (difficulty === 'hard') return b.wordCount - a.wordCount;
      return 0;
    });

    const questions = [];
    const usedSentences = new Set();

    // Determine target mix based on difficulty
    const tfRatio = difficulty === 'easy' ? 0.45 : difficulty === 'medium' ? 0.35 : 0.2;

    for (const cand of orderedCandidates) {
      if (questions.length >= requestedCount) break;
      if (usedSentences.has(cand.idx)) continue;

      const makeTF = Math.random() < tfRatio && questions.length > 0;

      if (!makeTF) {
        // Pick target keyword based on difficulty
        const sortedTerms = cand.terms.slice().sort((a, b) => {
          if (difficulty === 'easy') return b.freq - a.freq;
          if (difficulty === 'hard') return a.freq - b.freq || b.length - a.length;
          return (b.isProper ? 1 : 0) - (a.isProper ? 1 : 0) || b.freq - a.freq;
        });

        let builtMcq = null;
        for (const target of sortedTerms) {
          // Pick 3 distinct distractors not appearing in this sentence
          const distractorsPool = allTermsPool.filter(
            (p) => p.lower !== target.lower && !cand.s.toLowerCase().includes(p.lower)
          );

          const sortedDistractors = shuffleArray(distractorsPool).sort((a, b) => {
            if (difficulty === 'hard') {
              return Math.abs(a.length - target.length) - Math.abs(b.length - target.length);
            }
            return 0;
          });

          const chosenDistractors = [];
          const usedLower = new Set([target.lower]);
          for (const d of sortedDistractors) {
            if (!usedLower.has(d.lower)) {
              usedLower.add(d.lower);
              chosenDistractors.push(d.surface);
            }
            if (chosenDistractors.length === 3) break;
          }

          if (chosenDistractors.length < 3) continue;

          const blankRx = new RegExp('\\b' + escapeRegex(target.surface) + '\\b');
          const promptSentence = cand.s.replace(blankRx, '________');
          if (promptSentence === cand.s) continue;

          const optionsList = shuffleArray([target.surface, ...chosenDistractors]);
          builtMcq = {
            id: 'q_' + (questions.length + 1),
            type: 'mcq',
            prompt: `Fill in the blank: ${promptSentence}`,
            options: optionsList,
            correctIndex: optionsList.indexOf(target.surface),
            answerText: target.surface,
            explanation: `Source sentence: "${cand.s}"`
          };
          break;
        }

        if (builtMcq) {
          questions.push(builtMcq);
          usedSentences.add(cand.idx);
          continue;
        }
      }

      // True/False Question
      const makeTrue = Math.random() < 0.5;
      if (makeTrue) {
        questions.push({
          id: 'q_' + (questions.length + 1),
          type: 'tf',
          prompt: `True or False: ${cand.s}`,
          options: ['True', 'False'],
          correctIndex: 0,
          answerText: 'True',
          explanation: `True. This statement matches your study notes verbatim.`
        });
        usedSentences.add(cand.idx);
      } else {
        const falseVersion = createFalseStatement(cand.s, cand.terms, allTermsPool);
        if (falseVersion) {
          questions.push({
            id: 'q_' + (questions.length + 1),
            type: 'tf',
            prompt: `True or False: ${falseVersion.statement}`,
            options: ['True', 'False'],
            correctIndex: 1,
            answerText: 'False',
            explanation: falseVersion.explanation
          });
          usedSentences.add(cand.idx);
        } else {
          // Fallback to a True statement so valid material isn't skipped
          questions.push({
            id: 'q_' + (questions.length + 1),
            type: 'tf',
            prompt: `True or False: ${cand.s}`,
            options: ['True', 'False'],
            correctIndex: 0,
            answerText: 'True',
            explanation: `True. This statement matches your study notes verbatim.`
          });
          usedSentences.add(cand.idx);
        }
      }
    }

    if (questions.length === 0) {
      return {
        ok: false,
        reason: 'Could not extract enough distinct questions from this text. Try adding more detailed sentences with varied vocabulary.'
      };
    }

    return {
      ok: true,
      questions: shuffleArray(questions),
      actualCount: questions.length,
      requestedCount
    };
  }

  global.StudySphereAlgorithms = {
    summarizeText,
    generateQuiz
  };
})(window);
