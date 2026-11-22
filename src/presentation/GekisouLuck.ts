import { NoteSimulateJudgement } from "@haneoka/cassiopeia";

export type LuckDraw = 0 | 1 | 2 | 3;

export interface GekisouLuckResult {
  readonly result: LuckDraw;
  readonly timeMs: number;
}

export interface OurNotesGekisouLuckPresentation {
  readonly gauge: number;
  readonly gaugeMax: number;
  readonly rush: boolean;
  readonly points: number;
  readonly draw: GekisouLuckResult | null;
}

interface LuckState extends OurNotesGekisouLuckPresentation {
  readonly pending: number;
  readonly rushCombo: number;
  readonly next: LuckDraw | null;
  readonly randomState: number;
}

const NORMAL_GAUGE = 140;
const RUSH_GAUGE = 70;
const excludedOperations = new Set([0, 80, 82, 100, 101, 102, 103, 104, 105, 121, 122]);
const lightOperations = new Set([21, 60, 61, 62, 63, 120]);
const drawPoints = [0, 5, 10, 10] as const;

export function newGekisouLuck(seed: number): LuckState {
  return {
    gauge: 0,
    gaugeMax: NORMAL_GAUGE,
    rush: false,
    points: 0,
    draw: null,
    pending: 0,
    rushCombo: 0,
    next: null,
    randomState: seed >>> 0 || 1,
  };
}

/** MasterLiveGekisouLuckBasePoint and MasterLiveGekisouLuckBonusLot. */
export function advanceGekisouLuck(
  previous: LuckState,
  operateType: number,
  judgement: number,
  timeMs: number,
): LuckState {
  let randomState = previous.randomState;
  const sample = () => {
    randomState ^= randomState << 13;
    randomState ^= randomState >>> 17;
    randomState ^= randomState << 5;
    return (randomState >>> 0) / 0x100000000;
  };
  let charge = 0;
  if (
    judgement >= NoteSimulateJudgement.Bad &&
    judgement <= NoteSimulateJudgement.Just &&
    !excludedOperations.has(operateType)
  ) {
    const roll = sample();
    if (lightOperations.has(operateType)) charge = 2;
    else if (judgement === NoteSimulateJudgement.Good) charge = 3;
    else if (judgement === NoteSimulateJudgement.Great) charge = roll < 0.3 ? 6 : roll < 0.8 ? 5 : 7;
    else if (judgement >= NoteSimulateJudgement.Perfect) charge = roll < 0.2 ? 9 : roll < 0.5 ? 8 : 7;
  }
  let gauge = previous.gauge + charge;
  let pending = previous.pending + Math.floor(gauge / previous.gaugeMax);
  gauge %= previous.gaugeMax;
  if (pending === 0) return { ...previous, gauge, randomState };

  const rollLot = (rushCombo: number): LuckDraw => {
    const roll = sample();
    if (rushCombo === 0) return roll < 0.1 ? 0 : roll < 0.36 ? 1 : roll < 0.56 ? 2 : 3;
    const superLucky = rushCombo === 1 ? 0.1 : rushCombo === 2 ? 0.3 : rushCombo === 3 ? 0.5 : 0.7;
    return roll < superLucky ? 2 : 3;
  };
  const result = previous.next ?? rollLot(0);
  const rushCombo = result === 3 ? previous.rushCombo + 1 : 0;
  const gaugeMax = rushCombo > 0 ? RUSH_GAUGE : NORMAL_GAUGE;
  pending--;
  if (gaugeMax !== previous.gaugeMax && gauge > gaugeMax) {
    pending += Math.floor(gauge / gaugeMax);
    gauge %= gaugeMax;
  }
  const next = rollLot(rushCombo);
  return {
    gauge,
    gaugeMax,
    pending,
    rushCombo,
    next,
    randomState,
    rush: rushCombo > 0,
    points: previous.points + drawPoints[result],
    draw: { result, timeMs },
  };
}
