extends Node
## All dialogue of the game (autoload "Dialogs").
## talk(id) returns {"lines": [{who, text}], "end": Callable} and decides quest progress.

const NAMES := {
	"ren": "Ren", "elder": "Ancião Soun", "chef": "Daichi", "yui": "Yui", "mikan": "Dona Mikan",
	"sensei": "Sensei Tetsuo", "fuji": "Vovó Fuji", "kenta": "Kenta", "aiko": "Aiko", "guard1": "Guarda Ishi",
	"guard2": "Guarda Taka", "villager_m": "Mercador", "villager_f": "Sra. Haru", "monk": "Monge Ryoku",
	"hikari": "Hikari", "mochi": "Mochi", "sign": "Placa", "lantern": "Lanterna Sagrada",
}

const SHEETS := {
	"ren": "ren", "elder": "elder", "chef": "chef", "yui": "yui", "mikan": "mikan", "sensei": "sensei",
	"fuji": "fuji", "kenta": "kenta", "aiko": "aiko", "guard1": "guard", "guard2": "guard",
	"villager_m": "villager_m", "villager_f": "villager_f", "monk": "monk", "hikari": "hikari",
}

const SCROLL_TEXTS := [
	["Pergaminho da Fundação", "Há cem anos, viajantes perdidos numa noite sem lua seguiram pequenas lanternas até este vale escondido. Ali fundaram Torogakure, a Vila Oculta das Lanternas."],
	["Pergaminho da Chama", "A chama sagrada do santuário foi acesa pelo primeiro Ancião. Dizem que ela só obedece a quem tem um coração gentil."],
	["Pergaminho do Lámen", "O caldo Tsukimi leva ossos assados por doze horas, cebolinha da montanha... e um ingrediente secreto que nunca foi escrito em lugar nenhum."],
	["Pergaminho do Gato Lunar", "Na noite do festival, os gatos da vila sobem aos telhados para contar as lanternas. Se faltar alguma, miam até o amanhecer."],
	["Pergaminho do Shinobi", "Um verdadeiro ninja não é medido pelas técnicas que domina, mas pelas pessoas que protege."],
]


func portrait(who: String) -> Array:
	if who == "mikan":
		return ["res://assets/chars/mikan.png", Rect2(24, 22, 24, 22)]
	if SHEETS.has(who):
		return ["res://assets/chars/%s.png" % SHEETS[who], Rect2(24, 2, 24, 26)]
	return []


func _l(who: String, text: String) -> Dictionary:
	return {"who": who, "text": text}


func has_quest(id: String) -> bool:
	match Game.stage:
		Game.Stage.START:
			return id == "elder"
		Game.Stage.HELP:
			if Game.all_helped():
				return id == "elder"
			if id == "chef":
				return not Game.has_ramen and not Game.ramen_delivered
			if id == "sensei":
				return Game.has_ramen or (Game.training_started and not Game.training_done and Game.targets_count() >= Game.TARGET_COUNT)
			if id == "mikan":
				return (not Game.kitten_quest) or Game.kitten_following
	return false


func talk(id: String) -> Dictionary:
	var L: Array = []
	var end := Callable()
	var S := Game.Stage
	match id:
		"elder":
			if Game.stage == S.START:
				L.append(_l("elder", "Ah, Ren! Chegou na hora certa."))
				L.append(_l("elder", "Esta noite é o Festival das Lanternas de Torogakure. Há cem anos, as lanternas sagradas guiam nossos ancestrais de volta para casa."))
				L.append(_l("elder", "Mas a chama sagrada só pode ser acesa por um ninja que tenha ajudado o povo da vila."))
				L.append(_l("ren", "Pode deixar comigo, Ancião! O que eu preciso fazer?"))
				L.append(_l("elder", "Ajude três moradores: Daichi, do Lámen Tsukimi; o Sensei Tetsuo, no campo de treino; e Dona Mikan, da Pousada Gato Lunar."))
				L.append(_l("elder", "Depois volte aqui. Vou te ensinar a técnica que acende as lanternas."))
				end = func():
					Game.set_stage(S.HELP)
					Game.toast.emit("Nova missão: Ajude a vila!", "scroll")
					Audio.play_sfx("jingle")
			elif Game.stage == S.HELP:
				if Game.all_helped():
					L.append(_l("elder", "Muito bem, Ren! A vila inteira está falando de você."))
					L.append(_l("elder", "Observe com atenção... Katon: Chama da Lanterna!"))
					L.append(_l("elder", "Use o fogo para acender as quatro lanternas de pedra da praça. Por último, a Grande Lanterna da torre yagura."))
					L.append(_l("elder", "Quando as cinco brilharem, o festival começa!"))
					end = func():
						Game.set_stage(S.LANTERNS)
						Game.give_jutsu("fire")
				else:
					L.append(_l("elder", "Ainda há moradores precisando de ajuda. Veja a lista no canto da tela."))
					if not Game.ramen_delivered:
						L.append(_l("elder", "O Daichi do lámen fica na rua principal, a oeste."))
					if not Game.kitten_returned:
						L.append(_l("elder", "A Dona Mikan cuida da pousada ao lado do lámen."))
					if not Game.training_done:
						L.append(_l("elder", "O campo de treino fica a leste, depois da academia."))
			elif Game.stage == S.LANTERNS:
				L.append(_l("elder", "Faltam %d lanternas, Ren. Fique de frente para elas e use o Katon!" % (5 - Game.lanterns_count())))
				L.append(_l("elder", "O botão azul usa a técnica escolhida. O botão pequeno troca de técnica."))
			else:
				L.append(_l("elder", "Olhe para o céu, Ren... Os ancestrais agradecem."))
				L.append(_l("elder", "Você é um verdadeiro ninja de Torogakure."))
				if Game.scrolls_count() >= Game.SCROLL_COUNT:
					L.append(_l("elder", "E ainda encontrou os cinco pergaminhos perdidos! Nem eu conhecia toda essa história."))
				else:
					L.append(_l("elder", "Dizem que ainda há pergaminhos antigos perdidos pela vila... (%d/5)" % Game.scrolls_count()))
		"chef":
			if Game.stage == S.START:
				L.append(_l("chef", "Bem-vindo ao Lámen Tsukimi! O melhor caldo da vila, receita do meu avô."))
				L.append(_l("chef", "O Ancião estava te procurando na praça, Ren."))
			elif Game.stage == S.HELP and not Game.has_ramen and not Game.ramen_delivered:
				L.append(_l("chef", "Ren! Que sorte! O Sensei Tetsuo pediu o lámen de sempre, mas meu entregador sumiu no meio da festa!"))
				L.append(_l("chef", "Leve este lámen para ele no campo de treino, a leste, depois da academia. Rápido, antes que esfrie!"))
				end = func():
					Game.has_ramen = true
					Game.toast.emit("Você recebeu: Lámen Especial", "ramen")
					Audio.play_sfx("pickup")
					Game._changed()
			elif Game.has_ramen:
				L.append(_l("chef", "O campo de treino fica a leste, depois da academia ninja. Corre, Ren!"))
			elif Game.stage == S.FESTIVAL:
				L.append(_l("chef", "Que festival! Hoje o lámen é por conta da casa, herói!"))
			else:
				L.append(_l("chef", "O Sensei gostou? Haha! Meu caldo nunca falha."))
		"yui":
			if Game.stage == S.FESTIVAL:
				L.append(_l("yui", "As lanternas estão lindas! Guardei uma tigela especial para você, Ren."))
			else:
				L.append(_l("yui", "Meu pai diz que um bom lámen precisa de paciência... e de muito alho!"))
				L.append(_l("yui", "Hoje a vila inteira vem comer aqui antes do festival."))
		"sensei":
			if Game.has_ramen:
				L.append(_l("sensei", "Esse cheiro... é o lámen do Daichi! Você é um salva-vidas, Ren!"))
				L.append(_l("sensei", "(Slurp!) Perfeito. Agora vamos ver do que você é capaz."))
				L.append(_l("sensei", "Vou te ensinar a lançar shurikens. Acerte os três alvos do campo de treino!"))
				L.append(_l("sensei", "Fique de frente para o alvo e use o botão azul de técnica."))
				end = func():
					Game.has_ramen = false
					Game.ramen_delivered = true
					Game.training_started = true
					Game.give_jutsu("shuriken")
			elif Game.training_started and not Game.training_done:
				if Game.targets_count() >= Game.TARGET_COUNT:
					L.append(_l("sensei", "Excelente mira! Você tem talento, garoto."))
					L.append(_l("sensei", "Como recompensa, vou te ensinar o Passo Sombrio. Com ele você se move como o vento!"))
					end = func():
						Game.training_done = true
						Game.give_jutsu("dash")
				else:
					L.append(_l("sensei", "Mire com calma. Faltam %d alvos." % (Game.TARGET_COUNT - Game.targets_count())))
			elif Game.training_done:
				if Game.stage == S.FESTIVAL:
					L.append(_l("sensei", "Hah! Você acendeu as lanternas sagradas. Estou orgulhoso, Ren."))
				else:
					L.append(_l("sensei", "Continue treinando. Um ninja nunca para de aprender."))
			else:
				L.append(_l("sensei", "Hmpf. Estou faminto... O Daichi ficou de mandar o meu lámen."))
				L.append(_l("sensei", "Sem comida, sem treino!"))
		"mikan":
			if Game.stage == S.START:
				L.append(_l("mikan", "Miau~ Bem-vindo à Pousada Gato Lunar. Hoje estamos lotados por causa do festival!"))
			elif Game.kitten_returned:
				L.append(_l("mikan", "O Mochi não sai mais do meu lado. Miau~ Obrigada de novo, Ren-kun."))
			elif Game.kitten_following:
				L.append(_l("mikan", "MOCHI! Miaaau! Você o encontrou!"))
				L.append(_l("mikan", "Obrigada, Ren-kun! Esta noite o ofurô da pousada é por minha conta. Miau~"))
				end = func():
					Game.kitten_following = false
					Game.kitten_returned = true
					Game.toast.emit("Mochi voltou para casa!", "scroll")
					Audio.play_sfx("meow")
					Game._changed()
			elif Game.stage == S.HELP and not Game.kitten_quest:
				L.append(_l("mikan", "Ren-kun! Miau... que desastre!"))
				L.append(_l("mikan", "Meu filhote, o Mochi, fugiu com todo esse barulho de festa! Ele é branquinho com manchas laranja."))
				L.append(_l("mikan", "Ele adora brincar perto do santuário, no noroeste da vila. Pode procurá-lo para mim?"))
				end = func():
					Game.kitten_quest = true
					Game._changed()
			elif Game.kitten_quest:
				L.append(_l("mikan", "O santuário fica subindo o caminho de pedras, depois do portão vermelho. Miau..."))
			else:
				L.append(_l("mikan", "Miau~ Que noite bonita."))
		"mochi":
			L.append(_l("mochi", "Miau?"))
		"fuji":
			if "shuriken" in Game.jutsus:
				L.append(_l("fuji", "Hohoho! Shurikens do Tetsuo? Fui eu que forjei aquelas. Cuide bem delas!"))
			else:
				L.append(_l("fuji", "Kunais, shurikens, bombas de fumaça... Na minha época, a gente treinava com pedrinhas!"))
		"kenta":
			if "dash" in Game.jutsus:
				L.append(_l("kenta", "Uau! Eu vi você sumir numa nuvem de fumaça! Me ensina o Passo Sombrio?!"))
			else:
				L.append(_l("kenta", "Quando eu crescer vou ser o ninja mais rápido da vila. Mais rápido que você, Ren!"))
		"aiko":
			if Game.stage == S.FESTIVAL:
				L.append(_l("aiko", "Olha os fogos! Que noite perfeita..."))
			L.append(_l("aiko", "Dizem que há cinco pergaminhos antigos perdidos pela vila. Quem achar todos conhece a verdadeira história de Torogakure."))
			L.append(_l("aiko", "Você já achou %d." % Game.scrolls_count()))
		"guard1":
			if Game.stage == S.FESTIVAL:
				L.append(_l("guard1", "Foi você que acendeu as lanternas sagradas? Nada mal para quem dormia nas aulas!"))
			else:
				L.append(_l("guard1", "Alto lá! O portão fica fechado durante o festival. Ordens do Ancião."))
		"guard2":
			L.append(_l("guard2", "Nenhuma ameaça à vista. Só cheiro de takoyaki... meu turno não acaba nunca."))
		"villager_m":
			L.append(_l("villager_m", "Pêssegos fresquinhos! Rabanetes! Tudo colhido hoje cedo para o festival!"))
		"villager_f":
			L.append(_l("villager_f", "O banho público está lotado. Todo mundo quer ficar cheiroso para o festival!"))
		"monk":
			if Game.kitten_quest and not Game.kitten_following and not Game.kitten_returned:
				L.append(_l("monk", "Hm? Ouvi um miado vindo do lado leste do santuário, perto dos arbustos..."))
			else:
				L.append(_l("monk", "Este santuário guarda a chama original das lanternas. Ela nunca se apagou em cem anos."))
		"hikari":
			if "dash" in Game.jutsus:
				L.append(_l("hikari", "Passo Sombrio, é? Nada mal, Ren. Mas no próximo treino eu ganho!"))
			else:
				L.append(_l("hikari", "Ren! Ouvi falar da missão do Ancião. Boa sorte... mas não pense que vou pegar leve no próximo treino!"))
		_:
			L.append(_l("sign", "..."))
	return {"lines": L, "end": end}
