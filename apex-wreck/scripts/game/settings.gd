class_name Settings
## Player preferences saved on the device (user://settings.cfg; in a browser
## this lives in the site's storage).

const PATH := "user://settings.cfg"
const STEERING := ["stick", "buttons", "tilt"]

static var values := {
	"steering": "stick",     ## stick / buttons / tilt
	"assist": true,          ## steering help keeps you on the road
	"auto_gas": true,
	"sensitivity": 1.0,      ## 0.6 .. 1.6
	"lens": true,            ## sharpen + grade the 3D view
	"ai": 5,
	"cls": "viper",
	"loadout": ["chaingun", "flares"],
}
static var _loaded := false

static func get_value(key: String) -> Variant:
	_load()
	return values.get(key)

static func set_value(key: String, v: Variant) -> void:
	_load()
	values[key] = v
	var cf := ConfigFile.new()
	for k in values:
		cf.set_value("game", k, values[k])
	cf.save(PATH)

static func _load() -> void:
	if _loaded:
		return
	_loaded = true
	var cf := ConfigFile.new()
	if cf.load(PATH) == OK:
		for k in values:
			values[k] = cf.get_value("game", k, values[k])
