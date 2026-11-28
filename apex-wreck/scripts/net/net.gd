class_name Net
extends Node
## Online play over ENet (UDP). One player hosts (their PC runs the real
## race: physics, damage, laps) and others join by IP; each PC can bring
## several local players (split screen + online together).
##
##  · Lobby: clients send their local players; the host keeps the roster and
##    broadcasts it, then sends "start" with the full grid.
##  · Race: clients send their players' controls ~60 times a second; the
##    host sends a snapshot of every car ~30 times a second. Clients drive
##    their own cars locally straight away (no input lag) and are gently
##    corrected toward the host's version; other cars are smoothed toward
##    the latest snapshot, extrapolated by their velocity.

signal roster_changed
signal start_received(cfg: Dictionary)
signal status(text: String)

const PORT := 24565
const SNAP_HZ := 30.0
const INPUT_HZ := 60.0
const FLOATS := 22

var mode := "offline"            ## offline / host / client
var roster := {}                 ## peer id -> Array of {name, cls}
var race: Race
var _snap_t := 0.0
var _input_t := 0.0

func host(port := PORT) -> int:
	var peer := ENetMultiplayerPeer.new()
	var err := peer.create_server(port, 16)
	if err != OK:
		status.emit("Could not host on port %d (%s)" % [port, error_string(err)])
		return err
	multiplayer.multiplayer_peer = peer
	mode = "host"
	multiplayer.peer_connected.connect(func(id): status.emit("Player connected (%d)" % id))
	multiplayer.peer_disconnected.connect(_on_left)
	status.emit("Hosting on port %d — friends join with your IP address" % port)
	return OK

func join(ip: String, port := PORT) -> int:
	var peer := ENetMultiplayerPeer.new()
	var err := peer.create_client(ip, port)
	if err != OK:
		status.emit("Could not connect (%s)" % error_string(err))
		return err
	multiplayer.multiplayer_peer = peer
	mode = "client"
	multiplayer.connected_to_server.connect(func(): status.emit("Connected to %s" % ip); roster_changed.emit())
	multiplayer.connection_failed.connect(func(): status.emit("Connection failed"); leave())
	multiplayer.server_disconnected.connect(func(): status.emit("Host left"); leave())
	status.emit("Connecting to %s…" % ip)
	return OK

func leave() -> void:
	if multiplayer.multiplayer_peer:
		multiplayer.multiplayer_peer.close()
	multiplayer.multiplayer_peer = null
	mode = "offline"
	roster.clear()
	roster_changed.emit()

func my_id() -> int:
	return multiplayer.get_unique_id() if mode != "offline" else 1

func _on_left(id: int) -> void:
	roster.erase(id)
	status.emit("Player left (%d)" % id)
	_broadcast_roster()
	if race:
		race.net_peer_left(id)

# ---------- lobby ----------
## Tell the host (or ourselves, when hosting) who is playing on this PC.
func send_local_players(players: Array) -> void:
	if mode == "host":
		roster[1] = players
		_broadcast_roster()
	elif mode == "client" and multiplayer.multiplayer_peer.get_connection_status() == MultiplayerPeer.CONNECTION_CONNECTED:
		_rpc_players.rpc_id(1, players)

@rpc("any_peer", "reliable")
func _rpc_players(players: Array) -> void:
	if mode != "host":
		return
	roster[multiplayer.get_remote_sender_id()] = players.slice(0, 4)
	_broadcast_roster()

func _broadcast_roster() -> void:
	roster_changed.emit()
	if mode == "host":
		_rpc_roster.rpc(roster)

@rpc("authority", "reliable")
func _rpc_roster(r: Dictionary) -> void:
	roster = r
	roster_changed.emit()

func remote_player_count() -> int:
	var n := 0
	for id in roster:
		if int(id) != my_id():
			n += (roster[id] as Array).size()
	return n

## Host: build the grid from the roster and start everyone.
func host_start(cfg: Dictionary) -> void:
	_rpc_start.rpc(cfg)
	start_received.emit(cfg)

@rpc("authority", "reliable")
func _rpc_start(cfg: Dictionary) -> void:
	start_received.emit(cfg)

# ---------- race ----------
func _physics_process(dt: float) -> void:
	if race == null or mode == "offline" or not is_instance_valid(race):
		return
	if mode == "host":
		_snap_t += dt
		if _snap_t >= 1.0 / SNAP_HZ:
			_snap_t = 0.0
			_rpc_snapshot.rpc(race.net_snapshot())
	else:
		_input_t += dt
		if _input_t >= 1.0 / INPUT_HZ:
			_input_t = 0.0
			_rpc_input.rpc_id(1, race.net_local_inputs())

@rpc("authority", "unreliable_ordered")
func _rpc_snapshot(data: PackedFloat32Array) -> void:
	if race and is_instance_valid(race):
		race.net_apply_snapshot(data)

@rpc("any_peer", "unreliable_ordered")
func _rpc_input(data: PackedFloat32Array) -> void:
	if race and is_instance_valid(race) and mode == "host":
		race.net_apply_inputs(multiplayer.get_remote_sender_id(), data)

func send_feed(text: String) -> void:
	if mode == "host":
		_rpc_feed.rpc(text)

@rpc("authority", "reliable")
func _rpc_feed(text: String) -> void:
	if race and is_instance_valid(race):
		race.add_feed(text)

func send_results(res: Array) -> void:
	if mode == "host":
		_rpc_results.rpc(res)

@rpc("authority", "reliable")
func _rpc_results(res: Array) -> void:
	if race and is_instance_valid(race):
		race.net_results(res)
