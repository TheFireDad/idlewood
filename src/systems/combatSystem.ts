import * as THREE from 'three';
import type { WorldLayout } from '../world/types.ts';
import { getLakeNormalizedDist, getTerrainHeight } from '../world/terrain.ts';
import type { CombatEnemy, FloatingCombatText } from './types.ts';
import {
  computeCombatLoadout,
  type CombatLoadoutStats,
  type ItemStack,
} from './inventorySystem.ts';

export interface CombatVitals {
  hp: number;
  maxHp: number;
  stamina: number;
  maxStamina: number;
  mana: number;
  maxMana: number;
}

export interface CombatCallbacks {
  onLog: (msg: string, tone?: 'info' | 'action' | 'zone' | 'rest') => void;
  onFloatingText: (evt: FloatingCombatText) => void;
  onCameraShake: (intensity: number) => void;
  onPlayerDefeated: () => void;
  onPlayerSwing?: () => void;
}

export interface CombatAnimSnapshot {
  isSwinging: boolean;
  /** Normalized 0..1 progress through wind-up -> cleave -> follow-through. */
  swingProgress: number;
  /** +1 = right-to-left cleave, -1 = left-to-right backhand cleave. */
  comboDir: 1 | -1;
  attackHand: 'right_hand' | 'left_hand' | 'unarmed';
  isBlocking: boolean;
  hasShield: boolean;
  /** 0..1 decaying recoil pulse when absorbing a blocked/parried hit. */
  blockRecoil: number;
  hitstopActive: boolean;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
}

const MELEE_ARC_HALF_RAD = THREE.MathUtils.degToRad(44); // ~88° generous Valheim-style cleave arc
const MELEE_ARC_COS = Math.cos(MELEE_ARC_HALF_RAD);
const PARRY_WINDOW_SEC = 0.26; // ~250ms timed parry window
const HITSTOP_DURATION_SEC = 0.058; // ~58ms impact freeze

export class CombatSystem {
  readonly vfxGroup: THREE.Group;

  private loadout: CombatLoadoutStats;
  private readonly callbacks: CombatCallbacks;

  // Melee swing state
  private isSwinging = false;
  private swingElapsed = 0;
  private swingDuration = 0.4;
  private attackCooldownTimer = 0;
  private comboDir: 1 | -1 = 1;
  private comboResetTimer = 0;
  private readonly hitEnemyIds = new Set<string>();
  private softAimTargetYaw: number | null = null;
  private lowStaminaLogCooldown = 0;

  // Hitstop freeze timer (brief impact freeze for weighty melee hits)
  private hitstopTimer = 0;

  // Shield block & parry state
  private isBlocking = false;
  private blockHeldTime = 0;
  private blockRecoilTimer = 0;
  private readonly pendingPlayerPush = new THREE.Vector3();

  // Lightweight 3D VFX (sparks + melee cleave arc)
  private readonly sparks: SparkParticle[] = [];
  private readonly sparkGeo = new THREE.OctahedronGeometry(0.055, 0);
  private readonly slashArcMesh: THREE.Mesh;
  private readonly slashArcMat: THREE.MeshBasicMaterial;

  // Reusable math vectors
  private readonly tmpDir = new THREE.Vector3();

  constructor(callbacks: CombatCallbacks) {
    this.callbacks = callbacks;
    this.loadout = computeCombatLoadout([]);

    this.vfxGroup = new THREE.Group();
    this.vfxGroup.name = 'combat_vfx_group';

    // Faceted low-poly horizontal crescent arc shown briefly during the cleave window
    const slashGeo = new THREE.RingGeometry(0.65, 1.38, 12, 1, -MELEE_ARC_HALF_RAD, MELEE_ARC_HALF_RAD * 2);
    slashGeo.rotateX(-Math.PI / 2);
    slashGeo.rotateY(Math.PI / 2);
    this.slashArcMat = new THREE.MeshBasicMaterial({
      color: '#f2e4c4',
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    this.slashArcMesh = new THREE.Mesh(slashGeo, this.slashArcMat);
    this.slashArcMesh.visible = false;
    this.vfxGroup.add(this.slashArcMesh);
  }

  getLoadout(): CombatLoadoutStats {
    return this.loadout;
  }

  /**
   * Recomputes effective attack, block, armor, and max-vital stats from equipped items.
   */
  syncEquipment(equipment: ReadonlyArray<ItemStack | null>, vitals: CombatVitals): void {
    this.loadout = computeCombatLoadout(equipment);
    const nextMaxHp = 100 + this.loadout.maxHpBonus;
    const nextMaxSta = 100 + this.loadout.staminaBonus;

    // Preserve ratio smoothly when maxHp/maxStamina increases, clamp if decreased
    if (nextMaxHp > vitals.maxHp && vitals.hp === vitals.maxHp) {
      vitals.hp = nextMaxHp;
    }
    vitals.maxHp = nextMaxHp;
    vitals.hp = Math.min(vitals.hp, vitals.maxHp);

    if (nextMaxSta > vitals.maxStamina && vitals.stamina === vitals.maxStamina) {
      vitals.stamina = nextMaxSta;
    }
    vitals.maxStamina = nextMaxSta;
    vitals.stamina = Math.min(vitals.stamina, vitals.maxStamina);
  }

  isHitstopActive(): boolean {
    return this.hitstopTimer > 0;
  }

  isPlayerBlocking(): boolean {
    return this.isBlocking && !this.isSwinging;
  }

  setBlocking(active: boolean): void {
    if (active && !this.isBlocking) {
      this.blockHeldTime = 0;
    }
    this.isBlocking = active;
    if (!active) {
      this.blockHeldTime = 0;
    }
  }

  getAnimSnapshot(): CombatAnimSnapshot {
    return {
      isSwinging: this.isSwinging,
      swingProgress: this.isSwinging ? Math.min(1, this.swingElapsed / this.swingDuration) : 0,
      comboDir: this.comboDir,
      attackHand: this.loadout.attackHand,
      isBlocking: this.isPlayerBlocking(),
      hasShield: this.loadout.hasShield,
      blockRecoil: Math.min(1, this.blockRecoilTimer / 0.2),
      hitstopActive: this.hitstopTimer > 0,
    };
  }

  /**
   * Consumes any queued pushback impulse applied to the player from blocking/taking a hit.
   */
  consumePlayerPush(out: THREE.Vector3): boolean {
    if (this.pendingPlayerPush.lengthSq() < 1e-6) return false;
    out.copy(this.pendingPlayerPush);
    this.pendingPlayerPush.set(0, 0, 0);
    return true;
  }

  /**
   * Returns a subtle soft-aim yaw target during the swing wind-up so free-aim swings
   * feel responsive toward nearby enemies in the forward arc without hijacking the camera.
   */
  getSoftAimTargetYaw(): number | null {
    if (!this.isSwinging) return null;
    const progress = this.swingElapsed / this.swingDuration;
    if (progress > 0.32) return null;
    return this.softAimTargetYaw;
  }

  /**
   * Initiates a free-aim melee swing using the active equipped hand item (or unarmed defaults).
   */
  tryStartAttack(
    playerPos: THREE.Vector3,
    playerFacingYaw: number,
    vitals: CombatVitals,
    enemies: readonly CombatEnemy[],
  ): { started: boolean; staminaSpent: number } {
    if (this.isSwinging || this.attackCooldownTimer > 0) {
      return { started: false, staminaSpent: 0 };
    }

    const weapon = this.loadout.attackWeapon;
    if (vitals.stamina < weapon.staminaCost) {
      if (this.lowStaminaLogCooldown <= 0) {
        this.callbacks.onLog(`Not enough stamina to swing ${weapon.itemName}.`, 'info');
        this.lowStaminaLogCooldown = 1.4;
      }
      return { started: false, staminaSpent: 0 };
    }

    vitals.stamina = Math.max(0, vitals.stamina - weapon.staminaCost);

    // Alternate left-to-right / right-to-left on quick follow-up swings
    if (this.comboResetTimer > 0) {
      this.comboDir = this.comboDir === 1 ? -1 : 1;
    } else {
      this.comboDir = 1;
    }

    this.isSwinging = true;
    this.swingElapsed = 0;
    this.swingDuration = THREE.MathUtils.clamp(weapon.attackCooldown * 0.78, 0.34, 0.48);
    this.attackCooldownTimer = weapon.attackCooldown;
    this.comboResetTimer = weapon.attackCooldown + 1.05;
    this.hitEnemyIds.clear();

    // Find closest alive enemy inside a generous forward cone for a subtle wind-up turn nudge
    this.softAimTargetYaw = this.findSoftAimTargetYaw(playerPos, playerFacingYaw, weapon.reach + 1.15, enemies);
    this.callbacks.onPlayerSwing?.();

    return { started: true, staminaSpent: weapon.staminaCost };
  }

  private findSoftAimTargetYaw(
    playerPos: THREE.Vector3,
    facingYaw: number,
    searchRange: number,
    enemies: readonly CombatEnemy[],
  ): number | null {
    const fwdX = Math.sin(facingYaw);
    const fwdZ = Math.cos(facingYaw);
    let bestDist = Infinity;
    let bestYaw: number | null = null;

    for (const e of enemies) {
      if (!e.alive) continue;
      const dx = e.position.x - playerPos.x;
      const dz = e.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.05 || dist > searchRange + e.radius) continue;
      const dot = (dx * fwdX + dz * fwdZ) / dist;
      if (dot < 0.52) continue; // Within ~58° of facing direction
      if (dist < bestDist) {
        bestDist = dist;
        bestYaw = Math.atan2(dx, dz);
      }
    }
    return bestYaw;
  }

  private spawnSparks(worldPos: THREE.Vector3, colorHex: string, count: number, speedScale = 1): void {
    const mat = new THREE.MeshBasicMaterial({
      color: colorHex,
      transparent: true,
      opacity: 1,
    });
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(this.sparkGeo, mat.clone());
      mesh.position.copy(worldPos);
      const angle = Math.random() * Math.PI * 2;
      const spd = (1.8 + Math.random() * 3.4) * speedScale;
      const vel = new THREE.Vector3(
        Math.cos(angle) * spd,
        1.4 + Math.random() * 2.8 * speedScale,
        Math.sin(angle) * spd,
      );
      this.vfxGroup.add(mesh);
      this.sparks.push({
        mesh,
        vel,
        life: 0,
        maxLife: 0.24 + Math.random() * 0.16,
      });
    }
  }

  private updateSlashArcVfx(playerPos: THREE.Vector3, facingYaw: number): void {
    if (!this.isSwinging) {
      this.slashArcMesh.visible = false;
      return;
    }
    const progress = this.swingElapsed / this.swingDuration;
    if (progress < 0.24 || progress > 0.68) {
      this.slashArcMesh.visible = false;
      return;
    }
    const localT = (progress - 0.24) / 0.44; // 0..1 across cleave
    const alpha = Math.sin(localT * Math.PI) * 0.52;
    const reachScale = this.loadout.attackWeapon.reach / 2.2;

    this.slashArcMesh.visible = true;
    this.slashArcMesh.position.set(playerPos.x, playerPos.y + 1.12, playerPos.z);
    // Sweep yaw slightly along combo direction
    const sweepOffset = (localT - 0.5) * 0.55 * this.comboDir;
    this.slashArcMesh.rotation.set(0, facingYaw + sweepOffset, this.comboDir * 0.14);
    this.slashArcMesh.scale.setScalar(reachScale);
    this.slashArcMat.opacity = alpha;
  }

  private updateSparks(dt: number): void {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const p = this.sparks[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.vfxGroup.remove(p.mesh);
        (p.mesh.material as THREE.Material).dispose();
        this.sparks.splice(i, 1);
        continue;
      }
      p.vel.y -= 9.5 * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += 9 * dt;
      p.mesh.rotation.y += 11 * dt;
      const frac = 1 - p.life / p.maxLife;
      p.mesh.scale.setScalar(Math.max(0.15, frac));
      (p.mesh.material as THREE.MeshBasicMaterial).opacity = frac;
    }
  }

  /**
   * Advances combat timers, active cleave arc hit detection, spark VFX, and enemy AI.
   */
  update(
    rawDt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerFacingYaw: number,
    vitals: CombatVitals,
    enemies: readonly CombatEnemy[],
    layout: WorldLayout,
    camera: THREE.PerspectiveCamera,
    combatAllowed: boolean,
  ): void {
    this.updateSparks(rawDt);

    if (this.lowStaminaLogCooldown > 0) {
      this.lowStaminaLogCooldown = Math.max(0, this.lowStaminaLogCooldown - rawDt);
    }
    if (this.blockRecoilTimer > 0) {
      this.blockRecoilTimer = Math.max(0, this.blockRecoilTimer - rawDt);
    }

    // Brief hitstop freeze (~50–70ms) pauses melee/enemy motion for crisp tactile impact
    if (this.hitstopTimer > 0) {
      this.hitstopTimer = Math.max(0, this.hitstopTimer - rawDt);
      this.updateSlashArcVfx(playerPos, playerFacingYaw);
      return;
    }

    const dt = rawDt;

    if (this.attackCooldownTimer > 0) {
      this.attackCooldownTimer = Math.max(0, this.attackCooldownTimer - dt);
    }
    if (this.comboResetTimer > 0) {
      this.comboResetTimer = Math.max(0, this.comboResetTimer - dt);
    }
    if (this.isPlayerBlocking()) {
      this.blockHeldTime += dt;
    }

    // Advance player swing & run multi-enemy cleave hit detection during active frames
    if (this.isSwinging) {
      this.swingElapsed += dt;
      const progress = this.swingElapsed / this.swingDuration;

      if (progress >= 0.25 && progress <= 0.64) {
        this.evaluateMeleeArcHits(playerPos, playerFacingYaw, enemies);
      }

      if (this.swingElapsed >= this.swingDuration) {
        this.isSwinging = false;
        this.swingElapsed = 0;
        this.softAimTargetYaw = null;
      }
    }

    this.updateSlashArcVfx(playerPos, playerFacingYaw);
    this.updateEnemies(dt, elapsed, playerPos, playerFacingYaw, vitals, enemies, layout, camera, combatAllowed);
  }

  private evaluateMeleeArcHits(
    playerPos: THREE.Vector3,
    facingYaw: number,
    enemies: readonly CombatEnemy[],
  ): void {
    const weapon = this.loadout.attackWeapon;
    const fwdX = Math.sin(facingYaw);
    const fwdZ = Math.cos(facingYaw);
    let landedAny = false;

    for (const enemy of enemies) {
      if (!enemy.alive || this.hitEnemyIds.has(enemy.id)) continue;

      const dx = enemy.position.x - playerPos.x;
      const dz = enemy.position.z - playerPos.z;
      const dist = Math.hypot(dx, dz);
      const maxReach = weapon.reach + enemy.radius;
      if (dist > maxReach) continue;

      const dot = dist > 0.001 ? (dx * fwdX + dz * fwdZ) / dist : 1;
      const insideArc = dot >= MELEE_ARC_COS || dist <= enemy.radius + 0.55;
      if (!insideArc) continue;

      // Hit deduplication: each enemy can only be struck once per swing
      this.hitEnemyIds.add(enemy.id);
      landedAny = true;

      const isStaggeredBonus = enemy.staggerTimer > 0.05;
      const baseDmg = this.loadout.effectiveDamage;
      const finalDamage = Math.max(1, Math.round(baseDmg * (isStaggeredBonus ? 1.35 : 1.0)));

      enemy.hp = Math.max(0, enemy.hp - finalDamage);
      enemy.provoked = true;
      enemy.hitFlashTimer = 0.2;
      enemy.staggerTimer = Math.max(enemy.staggerTimer, 0.34);
      enemy.attackWindup = 0; // Interrupt wind-up on clean hit

      // Knockback impulse away from the player
      if (dist > 0.001) {
        enemy.knockbackVel.set((dx / dist) * weapon.knockback, 0, (dz / dist) * weapon.knockback);
      } else {
        enemy.knockbackVel.set(fwdX * weapon.knockback, 0, fwdZ * weapon.knockback);
      }

      // Impact VFX + floating damage number
      const impactPos = new THREE.Vector3(
        enemy.position.x,
        enemy.position.y + enemy.height * 0.72,
        enemy.position.z,
      );
      this.spawnSparks(impactPos, isStaggeredBonus ? '#ffcf54' : '#f5d28c', isStaggeredBonus ? 11 : 7, 1.0);
      this.callbacks.onFloatingText({
        worldPos: impactPos.clone().add(new THREE.Vector3(0, 0.35, 0)),
        text: isStaggeredBonus ? `${finalDamage}!` : `${finalDamage}`,
        tone: isStaggeredBonus ? 'crit' : 'damage',
      });

      this.syncEnemyHpBar(enemy);

      if (enemy.hp <= 0) {
        enemy.alive = false;
        enemy.provoked = false;
        enemy.respawnTimer = enemy.respawnSec;
        enemy.mesh.visible = false;
        enemy.hpBarGroup.visible = false;
        this.callbacks.onLog(
          `Defeated ${enemy.name} (Lv ${enemy.level}) with ${weapon.itemName} for ${finalDamage} DMG!`,
          'action',
        );
      } else {
        this.callbacks.onLog(
          `Hit ${enemy.name} with ${weapon.itemName} for ${finalDamage} DMG${isStaggeredBonus ? ' (Stagger Crit!)' : ''} (${enemy.hp}/${enemy.maxHp} HP).`,
          'action',
        );
      }
    }

    if (landedAny) {
      this.hitstopTimer = HITSTOP_DURATION_SEC;
      this.callbacks.onCameraShake(0.065);
    }
  }

  private resolveEnemyAttackOnPlayer(
    enemy: CombatEnemy,
    playerPos: THREE.Vector3,
    playerFacingYaw: number,
    vitals: CombatVitals,
  ): void {
    const dx = enemy.position.x - playerPos.x;
    const dz = enemy.position.z - playerPos.z;
    const dist = Math.hypot(dx, dz);
    const dirToEnemyX = dist > 0.001 ? dx / dist : Math.sin(playerFacingYaw);
    const dirToEnemyZ = dist > 0.001 ? dz / dist : Math.cos(playerFacingYaw);

    const fwdX = Math.sin(playerFacingYaw);
    const fwdZ = Math.cos(playerFacingYaw);
    const facingDot = dirToEnemyX * fwdX + dirToEnemyZ * fwdZ;

    const sparkOrigin = new THREE.Vector3(
      playerPos.x + fwdX * 0.55,
      playerPos.y + 1.18,
      playerPos.z + fwdZ * 0.55,
    );

    const canBlock = this.isPlayerBlocking() && facingDot >= 0.32 && vitals.stamina > 0.5;
    if (canBlock) {
      const isTimedParry = this.blockHeldTime <= PARRY_WINDOW_SEC;
      if (isTimedParry) {
        // Timed Parry: minimal stamina cost, 0 HP lost, heavy enemy stagger & knockback
        const staminaDrain = Math.max(
          3,
          Math.round(enemy.damage * (this.loadout.hasShield ? 0.28 : 0.48)),
        );
        vitals.stamina = Math.max(0, vitals.stamina - staminaDrain);
        this.blockRecoilTimer = 0.22;

        enemy.staggerTimer = 1.95;
        enemy.attackWindup = 0;
        enemy.hitFlashTimer = 0.25;
        enemy.knockbackVel.set(dirToEnemyX * 8.4, 0, dirToEnemyZ * 8.4);

        this.spawnSparks(sparkOrigin, '#ffe070', 13, 1.35);
        this.callbacks.onCameraShake(0.12);
        this.callbacks.onFloatingText({
          worldPos: sparkOrigin.clone().add(new THREE.Vector3(0, 0.5, 0)),
          text: 'PARRY!',
          tone: 'parry',
        });
        this.callbacks.onLog(
          `Timed Parry against ${enemy.name} with ${this.loadout.blockItemName}! (-${staminaDrain} STA, enemy staggered)`,
          'rest',
        );
        return;
      }

      // Standard Block: reduce incoming damage by blockMitigation & drain stamina
      const blockedAmount = enemy.damage * this.loadout.blockMitigation;
      const staminaDrain = Math.max(
        4,
        Math.round(blockedAmount * (this.loadout.hasShield ? 0.72 : 1.05)),
      );
      const prevSta = vitals.stamina;
      vitals.stamina = Math.max(0, vitals.stamina - staminaDrain);
      const guardBroken = prevSta > 0 && vitals.stamina <= 0;

      const rawChip = Math.max(0, enemy.damage - blockedAmount);
      const chipDamage =
        rawChip > 0.4 ? Math.max(1, Math.round(rawChip * (1 - this.loadout.armorMitigation))) : 0;
      if (chipDamage > 0) {
        vitals.hp = Math.max(0, vitals.hp - chipDamage);
      }

      this.blockRecoilTimer = guardBroken ? 0.3 : 0.18;
      this.pendingPlayerPush.set(-dirToEnemyX * (guardBroken ? 0.55 : 0.32), 0, -dirToEnemyZ * (guardBroken ? 0.55 : 0.32));

      this.spawnSparks(sparkOrigin, '#d6e3f0', 9, 1.0);
      this.callbacks.onCameraShake(guardBroken ? 0.13 : 0.08);
      this.callbacks.onFloatingText({
        worldPos: sparkOrigin.clone().add(new THREE.Vector3(0, 0.45, 0)),
        text: guardBroken ? 'GUARD BREAK!' : chipDamage > 0 ? `BLOCK (-${chipDamage})` : 'BLOCK',
        tone: 'block',
      });
      this.callbacks.onLog(
        guardBroken
          ? `Guard broken by ${enemy.name}! (${chipDamage > 0 ? `-${chipDamage} HP, ` : ''}stamina depleted)`
          : `Blocked ${enemy.name} with ${this.loadout.blockItemName} (${Math.round(this.loadout.blockMitigation * 100)}% mit, -${staminaDrain} STA${chipDamage > 0 ? `, -${chipDamage} HP` : ''}).`,
        'info',
      );
    } else {
      // Unblocked hit mitigated by equipped Armor (Head/Chest/Hands/Legs/Feet/Belt/Neck/Rings)
      const finalDmg = Math.max(1, Math.round(enemy.damage * (1 - this.loadout.armorMitigation)));
      vitals.hp = Math.max(0, vitals.hp - finalDmg);
      this.pendingPlayerPush.set(-dirToEnemyX * 0.4, 0, -dirToEnemyZ * 0.4);

      this.callbacks.onCameraShake(0.1);
      this.callbacks.onFloatingText({
        worldPos: playerPos.clone().add(new THREE.Vector3(0, 1.95, 0)),
        text: `-${finalDmg}`,
        tone: 'player_hit',
      });
      this.callbacks.onLog(
        `${enemy.name} struck you for ${finalDmg} DMG${this.loadout.totalArmor > 0 ? ` (${this.loadout.totalArmor} Armor)` : ''}.`,
        'info',
      );
    }

    if (vitals.hp <= 0) {
      this.callbacks.onPlayerDefeated();
    }
  }

  private syncEnemyHpBar(enemy: CombatEnemy): void {
    const ratio = THREE.MathUtils.clamp(enemy.hp / enemy.maxHp, 0, 1);
    enemy.hpBarFill.scale.x = Math.max(0.001, ratio);
    enemy.hpBarFill.position.x = -(1 - ratio) * 0.45;
    enemy.hpBarGroup.visible = enemy.alive && (enemy.hp < enemy.maxHp || enemy.provoked);
  }

  private setEnemyEmissiveTint(mesh: THREE.Object3D, hex: number, intensity: number): void {
    mesh.traverse((child) => {
      if (child instanceof THREE.Mesh && child.material instanceof THREE.MeshStandardMaterial) {
        if (!child.userData.__combatMatCloned) {
          child.material = child.material.clone();
          child.userData.__combatMatCloned = true;
        }
        child.material.emissive.setHex(hex);
        child.material.emissiveIntensity = intensity;
      }
    });
  }

  private updateEnemies(
    dt: number,
    elapsed: number,
    playerPos: THREE.Vector3,
    playerFacingYaw: number,
    vitals: CombatVitals,
    enemies: readonly CombatEnemy[],
    layout: WorldLayout,
    camera: THREE.PerspectiveCamera,
    combatAllowed: boolean,
  ): void {
    for (const e of enemies) {
      if (!e.alive) {
        e.respawnTimer -= dt;
        if (e.respawnTimer <= 0) {
          e.alive = true;
          e.hp = e.maxHp;
          e.provoked = false;
          e.staggerTimer = 0;
          e.attackWindup = 0;
          e.attackCooldownTimer = 0;
          e.knockbackVel.set(0, 0, 0);
          const ry = getTerrainHeight(e.homeX, e.homeZ, layout);
          e.position.set(e.homeX, ry, e.homeZ);
          e.mesh.position.copy(e.position);
          e.mesh.rotation.set(0, 0, 0);
          e.mesh.visible = true;
          this.setEnemyEmissiveTint(e.mesh, 0x000000, 0);
          this.syncEnemyHpBar(e);
        }
        continue;
      }

      if (e.attackCooldownTimer > 0) {
        e.attackCooldownTimer = Math.max(0, e.attackCooldownTimer - dt);
      }

      // Hit flash / wind-up telegraph glow
      if (e.hitFlashTimer > 0) {
        e.hitFlashTimer = Math.max(0, e.hitFlashTimer - dt);
        this.setEnemyEmissiveTint(e.mesh, 0xcc2b1d, (e.hitFlashTimer / 0.2) * 0.72);
      } else if (e.attackWindup > 0) {
        const pulse = 0.22 + (e.attackWindup / e.attackWindupDuration) * 0.45;
        this.setEnemyEmissiveTint(e.mesh, 0xd98a24, pulse);
      } else {
        this.setEnemyEmissiveTint(e.mesh, 0x000000, 0);
      }

      // Apply knockback impulse with crisp ground friction
      if (e.knockbackVel.lengthSq() > 0.01) {
        const nextX = e.position.x + e.knockbackVel.x * dt;
        const nextZ = e.position.z + e.knockbackVel.z * dt;
        if (getLakeNormalizedDist(nextX, nextZ, layout) >= 1.08) {
          e.position.x = nextX;
          e.position.z = nextZ;
        }
        const damp = Math.exp(-8.5 * dt);
        e.knockbackVel.multiplyScalar(damp);
      }

      // Stagger state (from hits or timed parries)
      if (e.staggerTimer > 0) {
        e.staggerTimer = Math.max(0, e.staggerTimer - dt);
        e.mesh.rotation.z = Math.sin(elapsed * 32) * 0.14 * Math.min(1, e.staggerTimer * 2);
        e.mesh.rotation.x = 0;
        e.position.y = getTerrainHeight(e.position.x, e.position.z, layout);
        e.mesh.position.copy(e.position);
        this.syncEnemyHpBar(e);
        if (e.hpBarGroup.visible) e.hpBarGroup.lookAt(camera.position);
        continue;
      }
      e.mesh.rotation.z = 0;

      const toPlayerX = playerPos.x - e.position.x;
      const toPlayerZ = playerPos.z - e.position.z;
      const distToPlayer = Math.hypot(toPlayerX, toPlayerZ);
      const distFromHome = Math.hypot(e.position.x - e.homeX, e.position.z - e.homeZ);

      // Passive chickens flee briefly when hit
      if (!e.hostile) {
        if (e.provoked && distToPlayer < 9.5 && distFromHome < 16) {
          if (distToPlayer > 0.01) {
            const fleeX = e.position.x - (toPlayerX / distToPlayer) * e.chaseSpeed * dt;
            const fleeZ = e.position.z - (toPlayerZ / distToPlayer) * e.chaseSpeed * dt;
            if (getLakeNormalizedDist(fleeX, fleeZ, layout) >= 1.1) {
              e.position.x = fleeX;
              e.position.z = fleeZ;
              e.mesh.rotation.y = Math.atan2(-toPlayerX, -toPlayerZ);
            }
          }
        } else {
          e.provoked = false;
          this.stepWander(e, dt, elapsed, layout);
        }
        e.position.y = getTerrainHeight(e.position.x, e.position.z, layout);
        e.mesh.position.copy(e.position);
        this.syncEnemyHpBar(e);
        if (e.hpBarGroup.visible) e.hpBarGroup.lookAt(camera.position);
        continue;
      }

      // Hostile Boars & Goblin Scouts: aggro, chase, telegraph wind-up, and attack!
      if (!combatAllowed) {
        e.provoked = false;
        e.attackWindup = 0;
        e.mesh.rotation.x = 0;
        this.stepWander(e, dt, elapsed, layout);
        e.position.y = getTerrainHeight(e.position.x, e.position.z, layout);
        e.mesh.position.copy(e.position);
        this.syncEnemyHpBar(e);
        if (e.hpBarGroup.visible) e.hpBarGroup.lookAt(camera.position);
        continue;
      }

      if (!e.provoked && distToPlayer <= e.aggroRange && distFromHome < e.leashRange) {
        e.provoked = true;
      } else if (e.provoked && (distFromHome > e.leashRange || distToPlayer > e.leashRange * 1.15)) {
        e.provoked = false;
        e.attackWindup = 0;
      }

      if (e.provoked) {
        // Face player
        if (distToPlayer > 0.01) {
          const targetYaw = Math.atan2(toPlayerX, toPlayerZ);
          const diff = Math.atan2(
            Math.sin(targetYaw - e.mesh.rotation.y),
            Math.cos(targetYaw - e.mesh.rotation.y),
          );
          e.mesh.rotation.y += diff * Math.min(1, dt * 10);
        }

        if (e.attackWindup > 0) {
          e.attackWindup += dt;
          // Lean back during telegraph so player can read & time their parry
          const windRatio = Math.min(1, e.attackWindup / e.attackWindupDuration);
          e.mesh.rotation.x = -0.26 * Math.sin(windRatio * Math.PI * 0.75);

          if (e.attackWindup >= e.attackWindupDuration) {
            e.attackWindup = 0;
            e.attackCooldownTimer = e.attackCooldown;
            e.mesh.rotation.x = 0.22; // Brief lunge tilt
            if (distToPlayer <= e.attackRange + 0.65) {
              this.resolveEnemyAttackOnPlayer(e, playerPos, playerFacingYaw, vitals);
            }
          }
        } else {
          e.mesh.rotation.x *= Math.max(0, 1 - dt * 10);
          if (distToPlayer <= e.attackRange && e.attackCooldownTimer <= 0) {
            e.attackWindup = 0.001; // Start telegraphed attack wind-up
          } else if (distToPlayer > e.attackRange * 0.82) {
            this.tmpDir.set(toPlayerX, 0, toPlayerZ).normalize();
            const nextX = e.position.x + this.tmpDir.x * e.chaseSpeed * dt;
            const nextZ = e.position.z + this.tmpDir.z * e.chaseSpeed * dt;
            if (getLakeNormalizedDist(nextX, nextZ, layout) >= 1.08) {
              e.position.x = nextX;
              e.position.z = nextZ;
            }
          }
        }
      } else {
        e.mesh.rotation.x *= Math.max(0, 1 - dt * 8);
        this.stepWander(e, dt, elapsed, layout);
      }

      e.position.y = getTerrainHeight(e.position.x, e.position.z, layout);
      e.mesh.position.copy(e.position);
      this.syncEnemyHpBar(e);
      if (e.hpBarGroup.visible) e.hpBarGroup.lookAt(camera.position);
    }
  }

  private stepWander(e: CombatEnemy, dt: number, elapsed: number, layout: WorldLayout): void {
    const t = elapsed * e.speed + e.phase;
    const tx = e.homeX + Math.cos(t) * e.wanderRadius;
    const tz = e.homeZ + Math.sin(t * 0.75) * e.wanderRadius;
    const dx = tx - e.position.x;
    const dz = tz - e.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.04) {
      const step = Math.min(dist, e.chaseSpeed * 0.45 * dt);
      const nx = e.position.x + (dx / dist) * step;
      const nz = e.position.z + (dz / dist) * step;
      if (getLakeNormalizedDist(nx, nz, layout) >= 1.1) {
        e.position.x = nx;
        e.position.z = nz;
      }
      e.mesh.rotation.y = Math.atan2(dx, dz);
    }
  }

  dispose(): void {
    for (const p of this.sparks) {
      this.vfxGroup.remove(p.mesh);
      (p.mesh.material as THREE.Material).dispose();
    }
    this.sparks.length = 0;
    this.sparkGeo.dispose();
    this.slashArcMesh.geometry.dispose();
    this.slashArcMat.dispose();
  }
}
