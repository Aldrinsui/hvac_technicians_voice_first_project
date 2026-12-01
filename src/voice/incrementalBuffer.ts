import type { IncrementalBufferSnapshot } from '../types/dialogue';

/**
 * Module 1: Streaming ASR & Incremental Stability Buffer
 *
 * Research Reference:
 * Addlesee, Yu, & Eshghi (COLING 2020),
 * "A Comprehensive Evaluation of Incremental Speech Recognition and Diarization
 * for Conversational AI".
 *
 * Mechanism Implemented:
 * - Streaming ASR engines produce flickering partial hypotheses that revise
 *   trailing tokens mid-utterance, leading to high Edit Overhead (EO) and
 *   unstable downstream slot extraction.
 * - This buffer maintains a token-level prefix agreement tracker across
 *   consecutive ASR interim frames.
 * - A token beyond the committed prefix is only promoted to `stableText` once
 *   it remains identical across `K = 2` consecutive interim frames (or on
 *   `isFinal === true`), isolating volatile tokens in `unstableTail`.
 * - Edit Overhead tracks every token revision/retraction observed across
 *   consecutive interim frames before stabilization.
 */
export class IncrementalStabilityBuffer {
  private readonly stabilityK: number;
  private committedTokens: string[] = [];
  private previousUnstableTokens: string[] = [];
  private tokenStabilityCounts: number[] = [];
  private editOverhead = 0;
  private frameCount = 0;

  constructor(stabilityK = 2) {
    if (stabilityK < 1) {
      throw new Error('stabilityK must be >= 1');
    }
    this.stabilityK = stabilityK;
  }

  /**
   * Ingest a new streaming ASR frame.
   * @param transcript Raw transcript text from SpeechRecognition
   * @param isFinal Whether SpeechRecognition marked this result as final
   */
  public ingestFrame(transcript: string, isFinal: boolean): IncrementalBufferSnapshot {
    this.frameCount += 1;
    const incomingTokens = tokenize(transcript);

    // Relative tokens beyond already-committed prefix for the active utterance.
    // Note: If the ASR engine retroactively revises a token that was earlier than
    // committedTokens.length (rare, but possible in some engines), we treat the
    // committed prefix as immutable per Addlesee et al.'s non-retractable commit
    // boundary, or align if the utterance started fresh.
    const committedLen = this.committedTokens.length;

    // Check if incoming transcript is a continuation (starts with committed prefix
    // or is longer/equal). If ASR reset to a new utterance without calling reset(),
    // handle gracefully by slicing beyond committedLen when prefix matches, else
    // treating incomingTokens as the active tail after checking prefix overlap.
    const prefixMatches = this.doesPrefixMatch(incomingTokens);
    const activeTokens = prefixMatches
      ? incomingTokens.slice(committedLen)
      : incomingTokens;

    if (!prefixMatches && committedLen > 0) {
      // ASR revised even inside committed boundary; count edit overhead for the delta
      // and re-evaluate from the Longest Common Prefix (LCP).
      const lcp = longestCommonPrefixLength(this.committedTokens, incomingTokens);
      const retractedCount = committedLen - lcp;
      this.editOverhead += retractedCount;
      this.committedTokens = incomingTokens.slice(0, lcp);
      const remainder = incomingTokens.slice(lcp);
      this.updateStabilityAndPromote(remainder, isFinal);
    } else {
      this.updateStabilityAndPromote(activeTokens, isFinal);
    }

    return this.getSnapshot();
  }

  private doesPrefixMatch(incomingTokens: string[]): boolean {
    if (incomingTokens.length < this.committedTokens.length) {
      return false;
    }
    for (let i = 0; i < this.committedTokens.length; i += 1) {
      if (incomingTokens[i] !== this.committedTokens[i]) {
        return false;
      }
    }
    return true;
  }

  private updateStabilityAndPromote(activeTokens: string[], isFinal: boolean): void {
    // 1. Measure Edit Overhead (token substitutions, insertions/revisions, deletions
    //    within the previously un-stabilized tail) per Addlesee et al. (2020).
    const minLen = Math.min(this.previousUnstableTokens.length, activeTokens.length);
    for (let i = 0; i < minLen; i += 1) {
      if (this.previousUnstableTokens[i] !== activeTokens[i]) {
        this.editOverhead += 1;
      }
    }
    if (this.previousUnstableTokens.length > activeTokens.length) {
      // Tokens retracted from tail
      this.editOverhead += this.previousUnstableTokens.length - activeTokens.length;
    }

    // 2. Compute consecutive prefix agreement counts against previousUnstableTokens
    const newCounts: number[] = [];
    for (let i = 0; i < activeTokens.length; i += 1) {
      if (i < this.previousUnstableTokens.length && activeTokens[i] === this.previousUnstableTokens[i]) {
        // Prefix continuity check: token at i only increments if all preceding tokens
        // in the active tail also remained unchanged (strict prefix agreement)
        const prevAligned = i === 0 || newCounts[i - 1] >= 2;
        newCounts.push(prevAligned ? (this.tokenStabilityCounts[i] ?? 1) + 1 : 1);
      } else {
        newCounts.push(1);
      }
    }

    if (isFinal) {
      // On isFinal, commit all remaining tokens immediately
      this.committedTokens.push(...activeTokens);
      this.previousUnstableTokens = [];
      this.tokenStabilityCounts = [];
      return;
    }

    // 3. Promote contiguous prefix tokens that achieved stabilityK consecutive frames
    let promoteCount = 0;
    while (promoteCount < activeTokens.length && newCounts[promoteCount] >= this.stabilityK) {
      promoteCount += 1;
    }

    if (promoteCount > 0) {
      this.committedTokens.push(...activeTokens.slice(0, promoteCount));
    }

    this.previousUnstableTokens = activeTokens.slice(promoteCount);
    this.tokenStabilityCounts = newCounts.slice(promoteCount);
  }

  public getSnapshot(): IncrementalBufferSnapshot {
    return {
      stableText: this.committedTokens.join(' '),
      unstableTail: this.previousUnstableTokens.join(' '),
      editOverhead: this.editOverhead,
      totalTokensCommitted: this.committedTokens.length,
      frameCount: this.frameCount,
    };
  }

  public reset(): void {
    this.committedTokens = [];
    this.previousUnstableTokens = [];
    this.tokenStabilityCounts = [];
    this.editOverhead = 0;
    this.frameCount = 0;
  }
}

function tokenize(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  return trimmed.split(/\s+/);
}

function longestCommonPrefixLength(a: string[], b: string[]): number {
  const minLen = Math.min(a.length, b.length);
  let i = 0;
  while (i < minLen && a[i] === b[i]) {
    i += 1;
  }
  return i;
}
