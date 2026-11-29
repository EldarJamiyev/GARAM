import type { TacticalFSMState } from '../simulation/BotBrain.js';

export type BTStatus = 'SUCCESS' | 'FAILURE' | 'RUNNING';

export interface BTNode<TContext> {
  readonly name: string;
  tick(ctx: TContext): BTStatus;
}

export class SelectorNode<TContext> implements BTNode<TContext> {
  public readonly name: string;
  private readonly children: readonly BTNode<TContext>[];

  constructor(name: string, children: readonly BTNode<TContext>[]) {
    this.name = name;
    this.children = children;
  }

  public tick(ctx: TContext): BTStatus {
    for (let i = 0; i < this.children.length; i++) {
      const status = this.children[i].tick(ctx);
      if (status !== 'FAILURE') return status;
    }
    return 'FAILURE';
  }
}

export class SequenceNode<TContext> implements BTNode<TContext> {
  public readonly name: string;
  private readonly children: readonly BTNode<TContext>[];

  constructor(name: string, children: readonly BTNode<TContext>[]) {
    this.name = name;
    this.children = children;
  }

  public tick(ctx: TContext): BTStatus {
    for (let i = 0; i < this.children.length; i++) {
      const status = this.children[i].tick(ctx);
      if (status !== 'SUCCESS') return status;
    }
    return 'SUCCESS';
  }
}

export class ConditionNode<TContext> implements BTNode<TContext> {
  public readonly name: string;
  private readonly predicate: (ctx: TContext) => boolean;

  constructor(name: string, predicate: (ctx: TContext) => boolean) {
    this.name = name;
    this.predicate = predicate;
  }

  public tick(ctx: TContext): BTStatus {
    return this.predicate(ctx) ? 'SUCCESS' : 'FAILURE';
  }
}

export class ActionNode<TContext> implements BTNode<TContext> {
  public readonly name: string;
  private readonly action: (ctx: TContext) => BTStatus;

  constructor(name: string, action: (ctx: TContext) => BTStatus) {
    this.name = name;
    this.action = action;
  }

  public tick(ctx: TContext): BTStatus {
    return this.action(ctx);
  }
}

export class DecoratorNode<TContext> implements BTNode<TContext> {
  public readonly name: string;
  private readonly child: BTNode<TContext>;
  private readonly transform: (status: BTStatus, ctx: TContext) => BTStatus;

  constructor(
    name: string,
    child: BTNode<TContext>,
    transform: (status: BTStatus, ctx: TContext) => BTStatus
  ) {
    this.name = name;
    this.child = child;
    this.transform = transform;
  }

  public tick(ctx: TContext): BTStatus {
    return this.transform(this.child.tick(ctx), ctx);
  }
}

export interface TacticalBTContext {
  // Status predicates
  isDead: boolean;
  isFreezeTime: boolean;
  shouldEscapeBomb: boolean;
  shouldDefuseBomb: boolean;
  shouldProtectDefuser?: boolean;
  shouldPlantBomb: boolean;
  shouldRetrieveBomb?: boolean;
  shouldDefendBomb?: boolean;
  shouldRetakeSite: boolean;
  shouldRescueHostage: boolean;
  inActiveFireHazard: boolean;
  isBlindedOrReloadingCritical: boolean;
  isLowHealthNeedCover: boolean;
  hasVisibleEnemy: boolean;
  shouldChaseTarget?: boolean;
  shouldThrowUtility: boolean;
  shouldExecuteFlank: boolean;
  hasSquadOrder: boolean;
  hasInvestigationTarget: boolean;
  isDefensiveAnchor: boolean;

  // Output selected by BT execution
  selectedState: TacticalFSMState;
  selectedAction:
    | 'DEAD'
    | 'FREEZE'
    | 'ESCAPE_BOMB'
    | 'DEFUSE_BOMB'
    | 'PROTECT_DEFUSER'
    | 'PLANT_BOMB'
    | 'RETRIEVE_BOMB'
    | 'DEFEND_BOMB'
    | 'RETAKE_SITE'
    | 'RESCUE_HOSTAGE'
    | 'EVADE_FIRE'
    | 'SEEK_COVER'
    | 'ENGAGE_ENEMY'
    | 'CHASE_TARGET'
    | 'DEPLOY_UTILITY'
    | 'EXECUTE_FLANK'
    | 'FOLLOW_SQUAD_ORDER'
    | 'INVESTIGATE_THREAT'
    | 'HOLD_ANGLE'
    | 'PATROL';
}

/**
 * Builds GARAM's canonical 6-branch deterministic tactical behavior tree:
 *   0. Lifecycle (DEAD / FREEZE_TIME)
 *   1. OBJECTIVE PRIORITY (Escape fatal blast -> Defuse -> Plant -> Retrieve Dropped C4 -> Hostage)
 *   2. SURVIVAL PRIORITY (Evade Molotov fire -> Blind/Reload/Low-HP cover retreat)
 *   3. COMBAT (Engage visible enemy)
 *   4. TEAM TACTICS (Protect Defuser -> Defend Planted C4 -> Retake Site -> Chase/Trade -> Utility -> Flank -> Squad order)
 *   5. INVESTIGATION (Recent gunshot/footstep/last-known position)
 *   6. DEFAULT (Hold anchor angle or patrol)
 */
export function createTacticalBehaviorTree(): BTNode<TacticalBTContext> {
  const select = (
    state: TacticalFSMState,
    action: TacticalBTContext['selectedAction']
  ): ActionNode<TacticalBTContext> =>
    new ActionNode(`Act:${action}`, (ctx) => {
      ctx.selectedState = state;
      ctx.selectedAction = action;
      return 'SUCCESS';
    });

  return new SelectorNode<TacticalBTContext>('TacticalRoot', [
    // 0. Lifecycle gates
    new SequenceNode('LifecycleDead', [
      new ConditionNode('IsDead', (c) => c.isDead),
      select('DEAD', 'DEAD'),
    ]),
    new SequenceNode('LifecycleFreeze', [
      new ConditionNode('IsFreezeTime', (c) => c.isFreezeTime),
      select('FREEZE_TIME', 'FREEZE'),
    ]),

    // 1. OBJECTIVE PRIORITY
    new SelectorNode('ObjectivePriority', [
      new SequenceNode('EscapeBombBlast', [
        new ConditionNode('ShouldEscapeBomb', (c) => c.shouldEscapeBomb),
        select('ESCAPE_BOMB', 'ESCAPE_BOMB'),
      ]),
      new SequenceNode('DefuseBomb', [
        new ConditionNode('ShouldDefuseBomb', (c) => c.shouldDefuseBomb),
        select('DEFUSE', 'DEFUSE_BOMB'),
      ]),
      new SequenceNode('PlantBomb', [
        new ConditionNode('ShouldPlantBomb', (c) => c.shouldPlantBomb),
        select('PLANT', 'PLANT_BOMB'),
      ]),
      new SequenceNode('RetrieveDroppedBomb', [
        new ConditionNode('ShouldRetrieveBomb', (c) => Boolean(c.shouldRetrieveBomb)),
        select('FOLLOW', 'RETRIEVE_BOMB'),
      ]),
      new SequenceNode('RescueHostage', [
        new ConditionNode('ShouldRescueHostage', (c) => c.shouldRescueHostage),
        select('FOLLOW', 'RESCUE_HOSTAGE'),
      ]),
    ]),

    // 2. SURVIVAL PRIORITY
    new SelectorNode('SurvivalPriority', [
      new SequenceNode('EvadeFire', [
        new ConditionNode('InActiveFireHazard', (c) => c.inActiveFireHazard),
        select('RETREAT', 'EVADE_FIRE'),
      ]),
      new SequenceNode('BlindOrReloadCover', [
        new ConditionNode('IsBlindedOrReloadingCritical', (c) => c.isBlindedOrReloadingCritical),
        select('SEEK_COVER', 'SEEK_COVER'),
      ]),
      new SequenceNode('LowHealthRetreat', [
        new ConditionNode('IsLowHealthNeedCover', (c) => c.isLowHealthNeedCover),
        select('SEEK_COVER', 'SEEK_COVER'),
      ]),
    ]),

    // 3. COMBAT
    new SequenceNode('CombatPriority', [
      new ConditionNode('HasVisibleEnemy', (c) => c.hasVisibleEnemy),
      select('ENGAGE', 'ENGAGE_ENEMY'),
    ]),

    // 4. TEAM TACTICS
    new SelectorNode('TeamTactics', [
      new SequenceNode('ProtectDefuser', [
        new ConditionNode('ShouldProtectDefuser', (c) => Boolean(c.shouldProtectDefuser)),
        select('DEFEND', 'PROTECT_DEFUSER'),
      ]),
      new SequenceNode('DefendPlantedBomb', [
        new ConditionNode('ShouldDefendBomb', (c) => Boolean(c.shouldDefendBomb)),
        select('DEFEND', 'DEFEND_BOMB'),
      ]),
      new SequenceNode('RetakeSite', [
        new ConditionNode('ShouldRetakeSite', (c) => c.shouldRetakeSite),
        select('RETAKE', 'RETAKE_SITE'),
      ]),
      new SequenceNode('ChaseOrTradeTarget', [
        new ConditionNode('ShouldChaseTarget', (c) => Boolean(c.shouldChaseTarget)),
        select('INVESTIGATE', 'CHASE_TARGET'),
      ]),
      new SequenceNode('DeployUtility', [
        new ConditionNode('ShouldThrowUtility', (c) => c.shouldThrowUtility),
        select('ENGAGE', 'DEPLOY_UTILITY'),
      ]),
      new SequenceNode('ExecuteFlank', [
        new ConditionNode('ShouldExecuteFlank', (c) => c.shouldExecuteFlank),
        select('FLANK', 'EXECUTE_FLANK'),
      ]),
      new SequenceNode('FollowSquadOrder', [
        new ConditionNode('HasSquadOrder', (c) => c.hasSquadOrder),
        select('PATROL', 'FOLLOW_SQUAD_ORDER'),
      ]),
    ]),

    // 5. INVESTIGATION
    new SequenceNode('InvestigationPriority', [
      new ConditionNode('HasInvestigationTarget', (c) => c.hasInvestigationTarget),
      select('INVESTIGATE', 'INVESTIGATE_THREAT'),
    ]),

    // 6. DEFAULT
    new SelectorNode('DefaultBehavior', [
      new SequenceNode('HoldAnchor', [
        new ConditionNode('IsDefensiveAnchor', (c) => c.isDefensiveAnchor),
        select('DEFEND', 'HOLD_ANGLE'),
      ]),
      select('PATROL', 'PATROL'),
    ]),
  ]);
}

