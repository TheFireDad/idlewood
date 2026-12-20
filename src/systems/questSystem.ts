import type { QuestSaveState } from './saveSystem.ts';

export const OPENING_QUEST_ID = 'welcome_to_idlewood';

export interface QuestStepDef {
  id: string;
  title: string;
  objective: string;
}

export interface QuestDef {
  id: string;
  title: string;
  steps: readonly QuestStepDef[];
}

export const WELCOME_QUEST: QuestDef = {
  id: OPENING_QUEST_ID,
  title: 'Welcome to Idlewood',
  steps: [
    {
      id: 'talk_innkeeper',
      title: 'Speak with the Innkeeper',
      objective: 'Speak to the Innkeeper behind the bar in the Idlewood Inn Great Room (press E).',
    },
    {
      id: 'equip_gear',
      title: 'Equip Starter Gear',
      objective: 'Open your Bag [I] and equip a weapon or piece of armor (double-click or drag).',
    },
    {
      id: 'crossroads_trial',
      title: 'Explore the Crossroads',
      objective:
        'Step outside to Idlewood Crossroads and test a melee swing (Left Click) or gather a resource.',
    },
    {
      id: 'return_innkeeper',
      title: 'Return to the Innkeeper',
      objective: 'Return to the Innkeeper inside Idlewood Inn to claim your starter reward.',
    },
  ],
};

export interface QuestTrackerView {
  title: string;
  stepText: string;
  objective: string;
  completed: boolean;
}

export interface QuestRewardPayload {
  coins: number;
  xpRewards: Array<{ skill: string; xp: number }>;
  bonusItems: Array<{ itemId: string; count: number }>;
}

export interface QuestCallbacks {
  onLog: (msg: string, tone?: 'info' | 'action' | 'zone' | 'rest') => void;
  onQuestChanged: () => void;
  onAwardReward: (reward: QuestRewardPayload) => void;
}

/**
 * Lightweight OSRS-style quest state machine tracking "Welcome to Idlewood"
 * and firing clean callbacks for HUD tracker updates and auto-save persistence.
 */
export class QuestSystem {
  private state: QuestSaveState = {
    activeQuestId: OPENING_QUEST_ID,
    completedQuestIds: [],
    stepIndex: 0,
    flags: {},
  };

  private readonly callbacks: QuestCallbacks;

  constructor(callbacks: QuestCallbacks) {
    this.callbacks = callbacks;
  }

  startNewCharacterQuests(): void {
    this.state = {
      activeQuestId: OPENING_QUEST_ID,
      completedQuestIds: [],
      stepIndex: 0,
      flags: {},
    };
    this.callbacks.onLog(
      `Quest Started: "${WELCOME_QUEST.title}" — ${WELCOME_QUEST.steps[0].objective}`,
      'zone',
    );
    this.callbacks.onQuestChanged();
  }

  loadState(saved: QuestSaveState): void {
    this.state = {
      activeQuestId: saved.activeQuestId,
      completedQuestIds: [...saved.completedQuestIds],
      stepIndex: saved.stepIndex,
      flags: { ...saved.flags },
    };
    // Ensure older saves without any quest initialized begin the tutorial quest cleanly
    if (!this.state.activeQuestId && !this.state.completedQuestIds.includes(OPENING_QUEST_ID)) {
      this.state.activeQuestId = OPENING_QUEST_ID;
      this.state.stepIndex = 0;
    }
    this.callbacks.onQuestChanged();
  }

  exportState(): QuestSaveState {
    return {
      activeQuestId: this.state.activeQuestId,
      completedQuestIds: [...this.state.completedQuestIds],
      stepIndex: this.state.stepIndex,
      flags: { ...this.state.flags },
    };
  }

  isOpeningQuestActive(): boolean {
    return this.state.activeQuestId === OPENING_QUEST_ID;
  }

  isOpeningQuestCompleted(): boolean {
    return this.state.completedQuestIds.includes(OPENING_QUEST_ID);
  }

  getOpeningQuestStepIndex(): number {
    if (this.isOpeningQuestCompleted()) return WELCOME_QUEST.steps.length;
    return this.state.stepIndex;
  }

  getTrackerView(): QuestTrackerView {
    if (this.isOpeningQuestCompleted()) {
      return {
        title: WELCOME_QUEST.title,
        stepText: 'Quest Complete',
        objective: 'Explore Idlewood, train skills, or hunt in the South Outskirts.',
        completed: true,
      };
    }

    const idx = Math.min(Math.max(0, this.state.stepIndex), WELCOME_QUEST.steps.length - 1);
    const step = WELCOME_QUEST.steps[idx];
    return {
      title: WELCOME_QUEST.title,
      stepText: `Step ${idx + 1} / ${WELCOME_QUEST.steps.length}`,
      objective: step.objective,
      completed: false,
    };
  }

  /**
   * Called when the player finishes the opening orientation dialogue with the Innkeeper.
   */
  completeStepTalkInnkeeper(alreadyHasGearEquipped: boolean): void {
    if (!this.isOpeningQuestActive() || this.state.stepIndex !== 0) return;

    this.state.flags.spokeToInnkeeper = true;
    if (alreadyHasGearEquipped) {
      this.state.flags.equippedStarterGear = true;
      this.state.stepIndex = 2;
      this.callbacks.onLog(
        `Quest Updated: "${WELCOME_QUEST.title}" — ${WELCOME_QUEST.steps[2].objective}`,
        'zone',
      );
    } else {
      this.state.stepIndex = 1;
      this.callbacks.onLog(
        `Quest Updated: "${WELCOME_QUEST.title}" — ${WELCOME_QUEST.steps[1].objective}`,
        'zone',
      );
    }
    this.callbacks.onQuestChanged();
  }

  /**
   * Called when the player equips any item or opens their satchel during Step 1.
   */
  notifyGearEquipped(): void {
    this.state.flags.equippedStarterGear = true;
    if (!this.isOpeningQuestActive() || this.state.stepIndex !== 1) return;

    this.state.stepIndex = 2;
    this.callbacks.onLog(
      `Quest Updated: "${WELCOME_QUEST.title}" — ${WELCOME_QUEST.steps[2].objective}`,
      'zone',
    );
    this.callbacks.onQuestChanged();
  }

  /**
   * Called when the player steps outside the Inn and performs a melee swing or gathers a resource.
   */
  notifyCrossroadsAction(kind: 'swing' | 'gather', isOutsideInn: boolean): void {
    if (!this.isOpeningQuestActive() || this.state.stepIndex !== 2) return;
    if (!isOutsideInn) return;

    this.state.flags.completedCrossroadsTrial = true;
    this.state.stepIndex = 3;
    const verb = kind === 'swing' ? 'tested your combat swing' : 'gathered resources';
    this.callbacks.onLog(
      `You ${verb} outside at Idlewood Crossroads! Quest Updated: ${WELCOME_QUEST.steps[3].objective}`,
      'zone',
    );
    this.callbacks.onQuestChanged();
  }

  /**
   * Called when the player returns to the Innkeeper on Step 3 to finish the quest.
   */
  completeOpeningQuest(): void {
    if (!this.isOpeningQuestActive() || this.state.stepIndex < 3) return;

    this.state.activeQuestId = null;
    if (!this.state.completedQuestIds.includes(OPENING_QUEST_ID)) {
      this.state.completedQuestIds.push(OPENING_QUEST_ID);
    }
    this.state.stepIndex = WELCOME_QUEST.steps.length;

    const reward: QuestRewardPayload = {
      coins: 25,
      xpRewards: [
        { skill: 'Combat', xp: 55 },
        { skill: 'Woodworking', xp: 35 },
      ],
      bonusItems: [{ itemId: 'bread', count: 2 }],
    };

    this.callbacks.onAwardReward(reward);
    this.callbacks.onLog(
      `Quest Complete: "${WELCOME_QUEST.title}"! Awarded 25 Gold Coins, +55 Combat XP, +35 Woodworking XP, and 2× Hearth Bread.`,
      'rest',
    );
    this.callbacks.onQuestChanged();
  }
}
