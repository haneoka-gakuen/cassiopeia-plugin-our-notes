import { NoteSimulateJudgement } from "@haneoka/cassiopeia";
import type { OurNotesGekisouMission, OurNotesGekisouRange } from "./Gekisou.js";
import type { RenderOverlaySprite } from "../render/types.js";
import { advanceGekisouLuck, newGekisouLuck, type OurNotesGekisouLuckPresentation } from "./GekisouLuck.js";

export interface OurNotesGekisouPresentationJudgement {
  readonly noteId: number;
  readonly noteTimeMs: number;
  readonly judgedAtMs: number;
  readonly judgement: number;
  readonly operateType?: number;
}

/** LiveSettingCreator supplies 500 ms plus the maximum of every MasterLiveJudgementTiming row. */
export interface OurNotesGekisouPresentationTiming {
  readonly completeDelayMs: number;
  readonly lastNoteSlowJudgeDelayMs: number;
}

export const OUR_NOTES_GEKISOU_PRESENTATION_TIMING: OurNotesGekisouPresentationTiming = Object.freeze({
  completeDelayMs: 500,
  lastNoteSlowJudgeDelayMs: 251,
});

export interface OurNotesGekisouCountdownPresentation {
  readonly rangeIndex: number | null;
  readonly mission: OurNotesGekisouMission | null;
  readonly count: 1 | 2 | 3 | null;
  readonly clip: "number1" | "number2" | "number3" | "out" | null;
  readonly clipTimeSeconds: number;
  readonly visible: boolean;
}

export interface OurNotesGekisouJustPresentation {
  readonly rangeIndex: number | null;
  readonly visible: boolean;
  readonly count: number;
  readonly lastJudgedAtMs: number | null;
  readonly lastAddedCount: number;
}

export interface OurNotesGekisouPresentationFrame {
  readonly enabled: boolean;
  readonly observedTimeMs: number;
  readonly countdown: OurNotesGekisouCountdownPresentation;
  readonly just: OurNotesGekisouJustPresentation;
  readonly combo: { readonly visible: boolean; readonly count: number };
  readonly luck: OurNotesGekisouLuckPresentation | null;
}

export interface OurNotesGekisouProjectionContext {
  readonly width: number;
  readonly height: number;
  /** Column-major Unity world to homogeneous clip coordinates. */
  readonly worldToClip: ArrayLike<number>;
  readonly displayPositionChanged: boolean;
  readonly small?: boolean;
  readonly displayScale?: number;
}

export interface OurNotesGekisouPresentationProjector {
  project(
    frame: OurNotesGekisouPresentationFrame,
    context: OurNotesGekisouProjectionContext,
  ): readonly RenderOverlaySprite[];
}

interface MissionEvent {
  readonly judgedAtMs: number;
  judgement: number;
  operateType: number;
  combo: number;
  luck?: ReturnType<typeof newGekisouLuck>;
}

function upperBound(events: readonly MissionEvent[], timeMs: number): number {
  let low = 0;
  let high = events.length;
  while (low < high) {
    const middle = (low + high) >>> 1;
    if (events[middle]!.judgedAtMs <= timeMs) low = middle + 1;
    else high = middle;
  }
  return low;
}

function updateCombos(events: MissionEvent[], start: number): void {
  let combo = events[start - 1]?.combo ?? 0;
  for (let i = start; i < events.length; i++) {
    const event = events[i]!;
    // GekisouController.RecalculateBonusDependentCounts accepts GOOD through JUST.
    combo = event.judgement >= NoteSimulateJudgement.Good ? combo + 1 : 0;
    event.combo = combo;
  }
}

/** Range-local results use canonical note membership and actual judgement timestamps. */
export class OurNotesGekisouPresentation {
  private readonly events: MissionEvent[][];
  private readonly counted = new Map<number, { range: number; event: MissionEvent }>();

  constructor(
    readonly ranges: readonly OurNotesGekisouRange[],
    public timing: OurNotesGekisouPresentationTiming = OUR_NOTES_GEKISOU_PRESENTATION_TIMING,
    private readonly luckSeed = 1,
  ) {
    this.events = ranges.map(() => []);
  }

  record(result: OurNotesGekisouPresentationJudgement): void {
    const rangeIndex = this.ranges.findIndex(
      (range) => range.startTimeMs <= result.noteTimeMs && result.noteTimeMs <= range.endTimeMs,
    );
    const mission = this.ranges[rangeIndex]?.mission;
    const operateType = result.operateType ?? 0;
    const counts =
      (mission === 3 && result.judgement === NoteSimulateJudgement.Just) ||
      ((mission === 1 || mission === 2) &&
        result.judgement >= NoteSimulateJudgement.Miss &&
        result.judgement <= NoteSimulateJudgement.Just);
    const old = this.counted.get(result.noteId);
    if (old) {
      const events = this.events[old.range]!;
      if (counts && old.range === rangeIndex && old.event.judgedAtMs === result.judgedAtMs) {
        if (old.event.judgement !== result.judgement || old.event.operateType !== operateType) {
          old.event.judgement = result.judgement;
          old.event.operateType = operateType;
          this.updateRange(old.range, events.indexOf(old.event));
        }
        return;
      }
      const index = events.indexOf(old.event);
      events.splice(index, 1);
      this.updateRange(old.range, index);
      this.counted.delete(result.noteId);
    }
    if (!counts) return;
    const event = { judgedAtMs: result.judgedAtMs, judgement: result.judgement, operateType, combo: 0 };
    const events = this.events[rangeIndex]!;
    const index = upperBound(events, result.judgedAtMs);
    events.splice(index, 0, event);
    this.updateRange(rangeIndex, index);
    this.counted.set(result.noteId, { range: rangeIndex, event });
  }

  reset(results: Iterable<OurNotesGekisouPresentationJudgement> = []): void {
    this.counted.clear();
    for (const events of this.events) events.length = 0;
    for (const result of results) this.record(result);
  }

  private updateRange(index: number, start: number): void {
    const events = this.events[index]!;
    const range = this.ranges[index]!;
    if (range.mission === 1) {
      updateCombos(events, start);
    } else if (range.mission === 2) {
      let luck = events[start - 1]?.luck ?? newGekisouLuck(this.luckSeed ^ Math.imul(index + 1, 0x9e3779b9));
      for (let i = start; i < events.length; i++) {
        const event = events[i]!;
        if (event.judgedAtMs <= range.endTimeMs) {
          luck = advanceGekisouLuck(luck, event.operateType, event.judgement, event.judgedAtMs);
        }
        event.luck = luck;
      }
    }
  }

  sample(
    observedTimeMs: number,
    options: { readonly enabled?: boolean; readonly completedRangeCount?: number } = {},
  ): OurNotesGekisouPresentationFrame {
    const enabled = options.enabled ?? true;
    const countdown: OurNotesGekisouCountdownPresentation = this.countdown(
      observedTimeMs,
      enabled,
      options.completedRangeCount,
    );
    let rangeIndex = -1;
    if (enabled) {
      for (let index = 0; index < this.ranges.length; index++) {
        if (this.ranges[index]!.startTimeMs > observedTimeMs) break;
        rangeIndex = index;
      }
    }
    const range = this.ranges[rangeIndex];
    const events = this.events[rangeIndex];
    const eventCount = events ? upperBound(events, observedTimeMs) : 0;
    const count = range?.mission === 3 ? eventCount : 0;
    const lastJudgedAtMs = count ? events![count - 1]!.judgedAtMs : null;
    let lastAddedCount = 0;
    for (let index = count - 1; index >= 0 && events![index]!.judgedAtMs === lastJudgedAtMs; index--) lastAddedCount++;
    return {
      enabled,
      observedTimeMs,
      countdown,
      just: {
        rangeIndex: range?.index ?? null,
        visible: range?.mission === 3 && observedTimeMs < range.endTimeMs,
        count,
        lastJudgedAtMs,
        lastAddedCount,
      },
      combo: {
        visible: range?.mission === 1 && observedTimeMs < range.endTimeMs,
        count: events?.[eventCount - 1]?.combo ?? 0,
      },
      luck:
        range?.mission === 2 && observedTimeMs < range.endTimeMs
          ? (events?.[eventCount - 1]?.luck ?? newGekisouLuck(this.luckSeed))
          : null,
    };
  }

  private countdown(timeMs: number, enabled: boolean, completedCount?: number): OurNotesGekisouCountdownPresentation {
    const hidden: OurNotesGekisouCountdownPresentation = {
      rangeIndex: null,
      mission: null,
      count: null,
      clip: null,
      clipTimeSeconds: 0,
      visible: false,
    };
    if (!enabled) return hidden;
    const completeDelay = this.timing.lastNoteSlowJudgeDelayMs + this.timing.completeDelayMs;
    const index = completedCount ?? this.ranges.findIndex((range) => timeMs < range.endTimeMs + completeDelay);
    const range = this.ranges[index];
    if (!range) return hidden;
    // Source TimeToGekisouRangeMs is an Int32, converted to Float32 before division.
    const remaining = Math.trunc(range.startTimeMs - Math.trunc(timeMs));
    const count = Math.floor(Math.fround(Math.fround(remaining) / 1000)) + 1;
    if (count > 3) return hidden;
    if (count < 1) {
      return {
        rangeIndex: range.index,
        mission: range.mission,
        count: null,
        clip: "out",
        clipTimeSeconds: Math.max(0, (timeMs - range.startTimeMs) / 1000),
        visible: true,
      };
    }
    const value = count as 1 | 2 | 3;
    return {
      rangeIndex: range.index,
      mission: range.mission,
      count: value,
      clip: `number${value}`,
      clipTimeSeconds: Math.max(0, (timeMs - (range.startTimeMs - value * 1000)) / 1000),
      visible: true,
    };
  }
}
