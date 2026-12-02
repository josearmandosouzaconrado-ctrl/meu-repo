extends Node
## Music (with crossfade) and pooled sound effects (autoload "Audio").

const MUSIC_DIR := "res://assets/audio/music/"
const SFX_DIR := "res://assets/audio/sfx/"

var _music_a: AudioStreamPlayer
var _music_b: AudioStreamPlayer
var _current: AudioStreamPlayer
var _current_name := ""
var _pool: Array[AudioStreamPlayer] = []
var _cache := {}
var _music_volume_db := -6.0


func _ready() -> void:
	process_mode = Node.PROCESS_MODE_ALWAYS
	_music_a = AudioStreamPlayer.new()
	_music_b = AudioStreamPlayer.new()
	for p in [_music_a, _music_b]:
		p.volume_db = -80.0
		add_child(p)
	_current = _music_a
	for i in 10:
		var s := AudioStreamPlayer.new()
		add_child(s)
		_pool.append(s)
	Game.load_settings_only()


func _load(path: String) -> AudioStream:
	if _cache.has(path):
		return _cache[path]
	if not ResourceLoader.exists(path):
		_cache[path] = null
		return null
	var s: AudioStream = load(path)
	_cache[path] = s
	return s


func play_music(name: String, fade := 1.2) -> void:
	if name == _current_name and _current.playing:
		return
	_current_name = name
	var stream := _load(MUSIC_DIR + name + ".ogg")
	if stream == null:
		return
	if stream is AudioStreamOggVorbis:
		(stream as AudioStreamOggVorbis).loop = true
	var old := _current
	var new_p := _music_b if _current == _music_a else _music_a
	new_p.stream = stream
	new_p.volume_db = -60.0
	new_p.play()
	_current = new_p
	var target := _music_volume_db if Game.music_on else -80.0
	var tw := create_tween().set_parallel(true)
	tw.tween_property(new_p, "volume_db", target, fade)
	if old.playing:
		tw.tween_property(old, "volume_db", -60.0, fade)
		tw.chain().tween_callback(old.stop)


func stop_music(fade := 1.0) -> void:
	_current_name = ""
	var p := _current
	var tw := create_tween()
	tw.tween_property(p, "volume_db", -60.0, fade)
	tw.tween_callback(p.stop)


func set_music_enabled(on: bool) -> void:
	Game.music_on = on
	_current.volume_db = _music_volume_db if on else -80.0
	Game.save_game()


func play_sfx(name: String, volume_db := 0.0, pitch := 1.0) -> void:
	var stream := _load(SFX_DIR + name + ".wav")
	if stream == null:
		return
	for p in _pool:
		if not p.playing:
			p.stream = stream
			p.volume_db = volume_db
			p.pitch_scale = pitch
			p.play()
			return
	var p0 := _pool[0]
	p0.stream = stream
	p0.volume_db = volume_db
	p0.pitch_scale = pitch
	p0.play()
