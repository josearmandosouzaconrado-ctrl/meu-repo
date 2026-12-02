class_name UIKit
## Small helpers to build pixel-art UI from code.

const INK := Color("2a1a14")
const CREAM := Color("f3e8d0")
const GOLD := Color("fde39a")


static func nine(path: String, margin: int) -> NinePatchRect:
	var n := NinePatchRect.new()
	n.texture = load(path)
	n.patch_margin_left = margin
	n.patch_margin_right = margin
	n.patch_margin_top = margin
	n.patch_margin_bottom = margin
	return n


static func style(path: String, margin: int, content := 6) -> StyleBoxTexture:
	var s := StyleBoxTexture.new()
	s.texture = load(path)
	s.texture_margin_left = margin
	s.texture_margin_right = margin
	s.texture_margin_top = margin
	s.texture_margin_bottom = margin
	s.content_margin_left = content + 2
	s.content_margin_right = content + 2
	s.content_margin_top = content
	s.content_margin_bottom = content
	return s


static func label(text: String, color := CREAM, size := 16) -> Label:
	var l := Label.new()
	l.text = text
	l.add_theme_color_override("font_color", color)
	l.add_theme_font_size_override("font_size", size)
	l.add_theme_constant_override("line_spacing", 1)
	return l


static func button(text: String) -> Button:
	var b := Button.new()
	b.text = text
	b.focus_mode = Control.FOCUS_NONE
	var n := style("res://assets/ui/panel.png", 8, 5)
	var h := style("res://assets/ui/panel.png", 8, 5)
	h.modulate_color = Color(1.25, 1.15, 0.9)
	var p := style("res://assets/ui/name_plate.png", 4, 5)
	b.add_theme_stylebox_override("normal", n)
	b.add_theme_stylebox_override("hover", h)
	b.add_theme_stylebox_override("pressed", p)
	b.add_theme_stylebox_override("focus", StyleBoxEmpty.new())
	b.add_theme_color_override("font_color", CREAM)
	b.add_theme_color_override("font_hover_color", GOLD)
	b.add_theme_color_override("font_pressed_color", Color.WHITE)
	return b


static func jutsu_icon(id: String) -> Texture2D:
	match id:
		"shuriken":
			return load("res://assets/icons/icon_shuriken.png")
		"fire":
			return load("res://assets/icons/icon_fire.png")
		"dash":
			return load("res://assets/icons/icon_dash.png")
		"ramen":
			return load("res://assets/icons/icon_ramen.png")
		"scroll":
			return load("res://assets/icons/icon_scroll.png")
	return null
