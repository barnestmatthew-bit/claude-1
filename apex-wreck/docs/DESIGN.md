# Apex Wreck — design

A stylised combat racer: sports cars, real-looking circuits, equip-before-you-race
weapons. Couch split screen (1–4 on one PC) **and** online from day one. Built in
Godot 4.6 for PC first; shrunk for phones later.

## Pillars

1. **Driving first.** It must be fun with weapons off: weighty, readable, drifty
   sports cars. Weapons add to racing; they never replace it.
2. **Fair fights.** Weapons are *chosen*, not rolled. Every attack has a counter
   the target can see coming and react to.
3. **Close racing without "rigged" feelings.** Catch-up exists, but it's visible
   and earned, not secret.
4. **Couch + online together.** A PC with 2 players can join an online race with
   2 more players elsewhere.

## What the research says (and what we do about it)

- **Chosen loadouts beat random items.** Blur's weapons are remembered as fair
  largely because there's no random weapon assignment, mines can be dodged and you
  hold a few slots ([MoeGamer on Blur/Split-Second](https://moegamer.net/2019/03/26/racer-essentials-split-second/),
  [Blur on Wikipedia](https://en.wikipedia.org/wiki/Blur_(video_game))). Mario Kart's
  position-weighted items create drama but players call it "rigged"
  ([Mario Wiki item odds](https://www.mariowiki.com/Mario_Kart_8_item_probability_distributions),
  [cheatcc](https://www.cheatcc.com/articles/why-mario-kart-s-rubber-band-ai-feels-rigged-not-just-hard/)).
  **→ Players equip 2 weapons + 1 defence in the garage. Pickups on track only
  refill ammo/energy; they never hand out new weapons.**
- **Every threat needs a counter.** Missiles ↔ flares / shield; mines ↔ visible,
  dodgeable; chaingun ↔ breaking line of sight, armour. Telegraph incoming fire
  ("MISSILE INCOMING").
- **Rubber-banding is a double-edged sword.** It can serve a game's core idea
  (Split/Second needs you behind people to use power plays —
  [Game Developer](https://www.gamedeveloper.com/design/rubber-banding-as-a-design-requirement)),
  but reviewers hate it when it feels arbitrary
  ([VGChartz review](https://www.vgchartz.com/article/258008/splitsecond/)).
  **→ No hidden AI speed boosts. Catch-up is visible and physical: slipstream,
  ammo pickups placed so trailing cars reach them first, and the leader is the
  natural missile target (lock-on picks the car ahead).**
- **Impact should scale with speed**, or combat feels weak
  ([racing design notes](https://gamedesignskills.com/game-design/racing/)).
  **→ Ram damage = relative impact speed; heavier cars deal more and take less.**
- **Balance by testing**: Blur ran a public multiplayer beta to tune power-ups.
  **→ All weapon numbers live in one data table (`car_defs.gd`/`weapons.gd`) so
  they're easy to tune; we log hits/wrecks per weapon.**

## Netcode

- Host-authoritative: one PC hosts (players host their own matches = free).
- Clients send inputs (with sequence numbers) every physics tick; the host
  simulates and broadcasts snapshots ~30 times a second.
- Remote cars are interpolated/extrapolated; your own car is predicted locally
  and corrected (client-side prediction + reconciliation —
  [overview](https://en.wikipedia.org/wiki/Client-side_prediction),
  [Unity's notes on prediction cost](https://docs.unity3d.com/Packages/com.unity.netcode@1.4/manual/intro-to-prediction.html)).
- Hit detection on the host; missiles are dead-reckoned on clients
  ([projectile netcode](https://medium.com/@geretti/netcode-series-part-4-projectiles-96427ac53633)).
- Several local players per PC each get their own car and input stream; the
  split screen and the network layer are independent (one shared world, many
  cameras), which avoids the duplicated-world trap reported in
  [the Godot forums](https://forum.godotengine.org/t/split-screen-networked-multiplayer/77697).

## Tech

- **Godot 4.6**, GDScript, **Jolt** physics, the **Mobile** renderer by default
  (runs on built-in graphics; Forward+ optional for strong PCs).
- **Car**: RigidBody3D with a ray per wheel — spring/damper suspension, a tyre
  grip curve per wheel, rear-wheel drive, handbrake drift, boost, air control,
  auto-righting ([raycast vehicle approach](https://github.com/Dechode/Godot-AdvancedVehicle),
  [suspension notes](https://forum.godotengine.org/t/raycast-car-suspension/38896)).
- **Split screen**: one shared World3D, one SubViewport + camera + HUD per local
  player ([GDQuest split screen](https://gdquest.com/library/split_screen_coop)).
- **Tracks** built from a spline in code (road, curbs, barriers, checkpoints),
  dressed with props; art pass later with Blender-made models.

## Content plan (first playable)

| | Viper (light) | Brawler (medium) | Juggernaut (heavy) |
|---|---|---|---|
| Top speed | high | mid | low |
| Grip / handling | sharp | balanced | heavy |
| Armour | 80 | 110 | 150 |
| Ram damage | low | mid | high |

Weapons: **Chaingun** (hitscan, overheats), **Hydra missiles** (lock-on, homing),
**Mines** (drop behind), **Rail shot** (charge, long range — later), **EMP** (later).
Defence: **Shield** (3 s), **Flares** (break locks). Wrecked → 3 s → respawn at
the last checkpoint with brief ghosting.

Modes: Combat Race first; Elimination, Arena, Team Race next.
