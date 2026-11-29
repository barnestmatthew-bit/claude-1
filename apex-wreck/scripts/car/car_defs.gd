class_name CarDefs
## Tuning for the three car classes and the weapons. Every balance number lives
## here so it's easy to adjust after playtests.

const CLASSES := {
	"viper": {
		"name": "Viper", "role": "Light · fast, fragile",
		"mass": 1150.0, "armour": 135.0,
		"engine": 15500.0, "top_speed": 74.0, "brake": 14000.0,
		"grip": 1.35, "steer_low": 0.62, "steer_high": 0.16,
		"spring": 30000.0, "damper": 2300.0, "rest": 0.30, "travel": 0.22,
		"wheel_r": 0.33, "wheelbase": 1.40, "track": 0.84, "mount_y": 0.32,
		"size": Vector3(1.9, 0.9, 4.5), "ram": 0.7, "color": Color("f5b700"),
		"model": "res://assets/cars/viper.glb",
	},
	"brawler": {
		"name": "Brawler", "role": "Medium · all-rounder",
		"mass": 1350.0, "armour": 160.0,
		"engine": 16500.0, "top_speed": 69.0, "brake": 15500.0,
		"grip": 1.28, "steer_low": 0.6, "steer_high": 0.15,
		"spring": 32000.0, "damper": 2500.0, "rest": 0.32, "travel": 0.24,
		"wheel_r": 0.34, "wheelbase": 1.43, "track": 0.84, "mount_y": 0.34,
		"size": Vector3(1.95, 1.0, 4.6), "ram": 1.0, "color": Color("c8102e"),
		"model": "res://assets/cars/brawler.glb",
	},
	"juggernaut": {
		"name": "Juggernaut", "role": "Heavy · armoured, rams",
		"mass": 1700.0, "armour": 220.0,
		"engine": 18500.0, "top_speed": 64.0, "brake": 18000.0,
		"grip": 1.2, "steer_low": 0.55, "steer_high": 0.14,
		"spring": 40000.0, "damper": 3100.0, "rest": 0.34, "travel": 0.26,
		"wheel_r": 0.36, "wheelbase": 1.45, "track": 0.86, "mount_y": 0.36,
		"size": Vector3(2.0, 1.1, 4.7), "ram": 1.6, "color": Color("0f8f8c"),
		"model": "res://assets/cars/juggernaut.glb",
	},
}

const WEAPONS := {
	"chaingun": {"name": "Twin Chainguns", "slot": "weapon", "icon": "🔫",
		"damage": 1.1, "rate": 14.0, "range": 140.0, "spread": 0.015, "heat_per_shot": 0.035, "cool": 0.45},
	"missiles": {"name": "Hydra Missiles", "slot": "weapon", "icon": "🚀",
		"damage": 20.0, "ammo": 6, "cooldown": 0.6, "speed": 95.0, "turn": 2.6, "lock_range": 160.0, "lock_cone": 0.42, "knock": 4500.0},
	"mines": {"name": "Spike Mines", "slot": "item", "icon": "💣",
		"damage": 16.0, "ammo": 3, "cooldown": 0.8, "radius": 3.2, "knock": 6500.0},
	"shield": {"name": "Deflector Shield", "slot": "defence", "icon": "🛡",
		"duration": 3.0, "cooldown": 12.0},
	"flares": {"name": "Flares", "slot": "defence", "icon": "✨",
		"duration": 1.2, "cooldown": 9.0},
}

## [weapon, defence]; mines are an item picked up from crates.
const DEFAULT_LOADOUT := {
	"viper": ["chaingun", "flares"],
	"brawler": ["missiles", "shield"],
	"juggernaut": ["chaingun", "shield"],
}
