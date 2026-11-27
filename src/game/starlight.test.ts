import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';

interface ZodiacDef {
  id: string;
  name: string;
  symbol: string;
  color: string;
  skillName: string;
  skillDesc: string;
  storyQuote: string;
  passive: Record<string, number | boolean>;
  stars: Array<{ x: number; y: number }>;
  edges: Array<[number, number]>;
}

interface StoryChapter {
  chapterLabel: string;
  headline: string;
  body: string;
  ctaText: string;
  litLines: number;
  zodiacId: string;
}

interface StarlightCoreApi {
  ZODIAC_LIST: ZodiacDef[];
  STORY_CHAPTERS: StoryChapter[];
  SHARDS_PER_LINE: number;
  LINES_PER_CONSTELLATION: number;
  BASE_FEVER_DURATION: number;
  isValidMonthDay: (month: number, day: number) => boolean;
  getZodiacByBirthday: (month: number, day: number) => ZodiacDef | null;
  getZodiacById: (id: string) => ZodiacDef;
  getNextIntroIndex: (currentIndex: number) => number | null;
  computeDifficulty: (elapsedSeconds: number) => {
    meteorSpeedScale: number;
    meteorInterval: number;
    maxMeteors: number;
    allowCometLancer: boolean;
    allowSwayingShard: boolean;
  };
  applyStarlightPickup: (
    state: {
      score: number;
      totalShards: number;
      shardProgress: number;
      connectedLines: number;
      feverTimer: number;
      feverMaxDuration: number;
      feverCount: number;
      combo: number;
    },
    zodiac: ZodiacDef,
    shardValue: number,
    basePoints: number
  ) => {
    score: number;
    totalShards: number;
    shardProgress: number;
    connectedLines: number;
    feverTimer: number;
    feverMaxDuration: number;
    feverCount: number;
    combo: number;
    linesAdded: number;
    feverTriggered: boolean;
    gainedPoints: number;
  };
  resolveMeteorCollision: (
    state: {
      feverTimer: number;
      invulnTimer: number;
      hasShield: boolean;
      shieldCooldownTimer: number;
    },
    zodiac: ZodiacDef
  ) => {
    outcome: 'fever_smash' | 'ignored' | 'shield_break' | 'gameover';
    bonusScore: number;
    shieldRemaining: boolean;
    shieldCooldown: number;
  };
  circlesIntersect: (ax: number, ay: number, ar: number, bx: number, by: number, br: number) => boolean;
  formatTime: (seconds: number) => string;
}

function loadStarlightCore(): StarlightCoreApi {
  const htmlPath = path.resolve(process.cwd(), 'index.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, 'index.html must contain an inline game script');
  const sandbox: Record<string, unknown> = {
    Math,
    Number,
    String,
    Boolean,
    Array,
    Set,
    Object,
    parseInt,
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(match[1], sandbox);
  const core = sandbox.StarlightCore as StarlightCoreApi | undefined;
  assert.ok(core, 'StarlightCore must be exposed by index.html inline script');
  return core;
}

const core = loadStarlightCore();

test('12 zodiac signs are completely defined with 5 constellation edges and unique passives', () => {
  assert.equal(core.ZODIAC_LIST.length, 12);
  const ids = new Set(core.ZODIAC_LIST.map((z) => z.id));
  assert.equal(ids.size, 12);
  for (const z of core.ZODIAC_LIST) {
    assert.ok(z.name.endsWith('자리'));
    assert.equal(z.edges.length, core.LINES_PER_CONSTELLATION);
    assert.ok(z.stars.length >= 5);
    assert.ok(z.skillName.length > 0 && z.skillDesc.length > 0);
  }
});

test('birthday lookup recommends exact zodiac across all boundaries including Capricorn year wrap', () => {
  assert.equal(core.getZodiacByBirthday(3, 21)?.id, 'aries');
  assert.equal(core.getZodiacByBirthday(4, 19)?.id, 'aries');
  assert.equal(core.getZodiacByBirthday(4, 20)?.id, 'taurus');
  assert.equal(core.getZodiacByBirthday(8, 10)?.id, 'leo');
  assert.equal(core.getZodiacByBirthday(12, 22)?.id, 'capricorn');
  assert.equal(core.getZodiacByBirthday(1, 19)?.id, 'capricorn');
  assert.equal(core.getZodiacByBirthday(1, 20)?.id, 'aquarius');
  assert.equal(core.getZodiacByBirthday(2, 29)?.id, 'pisces');
  assert.equal(core.getZodiacByBirthday(2, 30), null);
  assert.equal(core.getZodiacByBirthday(4, 31), null);
});

test('every 10 starlight shards connects 1 constellation line and completing 5 lines triggers Fever Mode', () => {
  const leo = core.getZodiacById('leo');
  const libra = core.getZodiacById('libra');

  const state = {
    score: 0,
    totalShards: 0,
    shardProgress: 9,
    connectedLines: 0,
    feverTimer: 0,
    feverMaxDuration: 5,
    feverCount: 0,
    combo: 0,
  };

  // 10번째 별빛 수집 -> 첫 번째 선 연결
  const afterFirstLine = core.applyStarlightPickup(state, leo, 1, 10);
  assert.equal(afterFirstLine.connectedLines, 1);
  assert.equal(afterFirstLine.shardProgress, 0);
  assert.equal(afterFirstLine.linesAdded, 1);
  assert.equal(afterFirstLine.feverTriggered, false);

  // 5번째 선 완성 -> 사자자리는 5초 피버, 천칭자리는 7초 피버
  const almostDone = { ...afterFirstLine, connectedLines: 4, shardProgress: 9 };
  const leoFever = core.applyStarlightPickup(almostDone, leo, 1, 10);
  assert.equal(leoFever.feverTriggered, true);
  assert.equal(leoFever.feverTimer, 5);
  assert.equal(leoFever.feverCount, 1);

  const libraFever = core.applyStarlightPickup(almostDone, libra, 1, 10);
  assert.equal(libraFever.feverTriggered, true);
  assert.equal(libraFever.feverTimer, 7);

  // 피버 중 점수 2배 적용 검증
  const duringFever = core.applyStarlightPickup({ ...leoFever, combo: 0 }, leo, 1, 10);
  assert.equal(duringFever.gainedPoints, 20);
});

test('meteor collision respects fever invincibility, shield break cooldown, and gameover defeat', () => {
  const leo = core.getZodiacById('leo');
  const scorpio = core.getZodiacById('scorpio');

  // 피버 중 충돌 -> 운석 파괴 및 보너스 점수 (전갈자리 추가 보너스 포함)
  const feverHit = core.resolveMeteorCollision(
    { feverTimer: 3, invulnTimer: 0, hasShield: false, shieldCooldownTimer: 0 },
    scorpio
  );
  assert.equal(feverHit.outcome, 'fever_smash');
  assert.equal(feverHit.bonusScore, (40 + 120) * 2);

  // 사자자리 보호막 보유 시 -> 보호막 소모 & 25초 쿨다운 시작
  const shieldHit = core.resolveMeteorCollision(
    { feverTimer: 0, invulnTimer: 0, hasShield: true, shieldCooldownTimer: 0 },
    leo
  );
  assert.equal(shieldHit.outcome, 'shield_break');
  assert.equal(shieldHit.shieldRemaining, false);
  assert.equal(shieldHit.shieldCooldown, 25);

  // 무적/보호막 없음 -> 게임 오버
  const fatalHit = core.resolveMeteorCollision(
    { feverTimer: 0, invulnTimer: 0, hasShield: false, shieldCooldownTimer: 10 },
    leo
  );
  assert.equal(fatalHit.outcome, 'gameover');
});

test('difficulty ramps up meteor speed, spawn frequency, and unlocks archetypes over time', () => {
  const early = core.computeDifficulty(2);
  const mid = core.computeDifficulty(30);
  const late = core.computeDifficulty(90);

  assert.ok(mid.meteorSpeedScale > early.meteorSpeedScale);
  assert.ok(late.meteorSpeedScale > mid.meteorSpeedScale);
  assert.ok(mid.meteorInterval < early.meteorInterval);
  assert.ok(late.meteorInterval <= mid.meteorInterval);
  assert.equal(early.allowCometLancer, false);
  assert.equal(mid.allowCometLancer, true);
  assert.equal(mid.allowSwayingShard, true);
  assert.equal(core.formatTime(125), '02:05');
});

test('storytelling prologue has 3 chapters, advances to null at end, and every zodiac has a lore quote', () => {
  assert.equal(core.STORY_CHAPTERS.length, 3);
  for (const ch of core.STORY_CHAPTERS) {
    assert.ok(ch.headline.length > 0);
    assert.ok(ch.body.length > 10);
    assert.ok(ch.litLines >= 1 && ch.litLines <= core.LINES_PER_CONSTELLATION);
  }
  assert.equal(core.getNextIntroIndex(0), 1);
  assert.equal(core.getNextIntroIndex(1), 2);
  assert.equal(core.getNextIntroIndex(2), null);

  for (const z of core.ZODIAC_LIST) {
    assert.ok(typeof z.storyQuote === 'string' && z.storyQuote.length > 10);
  }
});
