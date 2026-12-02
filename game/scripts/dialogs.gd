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


const CHIEFS := {
	"miragem": {"name": "Matriarca Sarai", "sheet": "villager_f",
		"hello": ["Um viajante de Torogakure? Bem-vindo ao oásis, onde até as miragens têm nome.",
			"As caravanas cruzam as Dunas Douradas guiadas pelas estrelas... e por boas histórias."],
		"thanks": "Uma lanterna da amizade! Vamos pendurá-la na tenda mais alta. À noite, as caravanas vão segui-la como uma estrela."},
	"yukimine": {"name": "Abade Seiren", "sheet": "monk",
		"hello": ["Subir até o mosteiro com esse frio? Você tem a teimosia de um verdadeiro ninja.",
			"Aqui guardamos o Sino de Gelo. Dizem que ele só toca quando duas nações fazem as pazes."],
		"thanks": "A chama da sua vila vai aquecer o sino de gelo. Que ele toque pela amizade entre nossos povos."},
	"moinhos": {"name": "Moleiro Taro", "sheet": "villager_m",
		"hello": ["As rodas d'água nunca param, e eu também não! O que traz você aos Mil Rios?",
			"Cada riacho daqui tem um nome. Eu sei todos de cor... são mil, viu?"],
		"thanks": "Uma lanterna para a nossa ponte principal! Os barqueiros vão adorar."},
	"forja": {"name": "Mestra Hinoe", "sheet": "sensei",
		"hello": ["Cuidado com as faíscas, garoto. Aqui o fogo é trabalho, não festa.",
			"As melhores lâminas do mundo nascem no calor do Vulcão Rubro."],
		"thanks": "Hm. Uma chama acesa com o coração... Vou guardá-la na forja. Talvez ela tempere um aço mais gentil."},
	"farol": {"name": "Faroleiro Umi", "sheet": "chef",
		"hello": ["Os barcos se perdem nas marés sem uma boa luz. Você veio de longe, hein?",
			"Meu farol tem cem anos. Igual ao festival de vocês, dizem."],
		"thanks": "Esta lanterna vai brilhar ao lado do farol. Nenhum pescador vai se perder esta noite."},
	"sussurro": {"name": "Guardiã Kaze", "sheet": "hikari",
		"hello": ["Psiu... escute. Os bambus estão contando que você chegou.",
			"Quem aprende a ouvir o vento nunca se perde na floresta."],
		"thanks": "Vamos pendurar sua lanterna no bambu mais alto. Quando o vento passar, ela vai dançar."},
	"libelulas": {"name": "Anciã Numa", "sheet": "fuji",
		"hello": ["Cuidado com as tábuas soltas! As libélulas daqui brilham, mas não iluminam o caminho.",
			"Moro nestas palafitas há oitenta anos. O pântano é traiçoeiro, mas generoso."],
		"thanks": "Uma lanterna! Agora as libélulas vão morrer de inveja. Hohoho!"},
	"kitsune": {"name": "Sacerdotisa Kohaku", "sheet": "yui",
		"hello": ["As raposas me avisaram que um viajante viria. Elas nunca erram... quase nunca.",
			"Cada portão vermelho do santuário foi doado por alguém que encontrou o seu caminho."],
		"thanks": "Os mil portões vão brilhar com a sua lanterna. As raposas agradecem, Ren."},
	"mergulho": {"name": "Mergulhadora Sango", "sheet": "aiko",
		"hello": ["Veio pelo mar? Então já sabe: as pérolas mais bonitas ficam nas águas mais calmas.",
			"Eu prendo a respiração por quatro minutos. Quer apostar?"],
		"thanks": "Vou levar a lanterna até a lagoa. À noite, as pérolas vão refletir a luz como estrelas no fundo do mar."},
	"cavaleiros": {"name": "Jovem Temur", "sheet": "kenta",
		"hello": ["Você anda a pé pelas estepes? Corajoso! Aqui até as crianças cavalgam.",
			"Nosso acampamento muda de lugar a cada lua. Você teve sorte de nos achar!"],
		"thanks": "Vamos amarrar sua lanterna na bandeira do acampamento. Ela vai viajar com a gente pelo mundo todo!"},
	"corujas": {"name": "Mestre Fukuro", "sheet": "guard",
		"hello": ["Hoo... um visitante de dia? Os ninjas da Floresta das Corujas preferem a noite.",
			"Daqui de cima das árvores, a gente vê o mundo inteiro dormir."],
		"thanks": "Uma lanterna para as noites sem lua. Hoo... nossos ninjas vão agradecer."},
}

const LANDMARK_TEXT := {
	"lago_espelho": "O lago reflete o céu... e, por um instante, você vê o Festival das Lanternas acontecendo em todas as vilas do mundo.",
	"arvore_ancestral": "A casca da árvore é quente. Dizem que ela guarda a memória de todas as lanternas já acesas.",
	"estatuas": "Mil estátuas de viajantes, todas olhando para o leste... na direção de Torogakure.",
	"muralha": "Uma inscrição antiga na pedra: \"Nenhuma muralha separa quem compartilha a mesma luz.\"",
	"ruinas_farol": "Entre as pedras, você encontra o pavio do primeiro farol do mundo. Ainda está morno.",
	"cratera": "O calor é intenso. Lá no fundo, a lava brilha como uma enorme lanterna.",
}


func display_name(who: String) -> String:
	if who.begins_with("chief_"):
		return CHIEFS.get(who.substr(6), {}).get("name", "")
	return NAMES.get(who, "")


func village_talk(id: String) -> Dictionary:
	var c: Dictionary = CHIEFS.get(id, {})
	var who := "chief_" + id
	var L: Array = []
	var end := Callable()
	if c.is_empty():
		return {"lines": L, "end": end}
	if Game.delivered.has(id):
		L.append(_l(who, c["thanks"]))
	else:
		for t in c["hello"]:
			L.append(_l(who, t))
		if Game.journey_started:
			L.append(_l("ren", "Trouxe uma lanterna da amizade de Torogakure para vocês!"))
			L.append(_l(who, c["thanks"]))
			end = func(): Game.deliver(id)
	return {"lines": L, "end": end}


func portrait(who: String) -> Array:
	if who == "mikan":
		return ["res://assets/chars/mikan.png", Rect2(24, 22, 24, 22)]
	if who.begins_with("chief_"):
		var c: Dictionary = CHIEFS.get(who.substr(6), {})
		if not c.is_empty():
			return ["res://assets/chars/%s.png" % c["sheet"], Rect2(24, 2, 24, 26)]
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
			elif not Game.journey_started:
				L.append(_l("elder", "Ren... o festival foi um sucesso. Mas a luz de Torogakure não deve ficar só aqui."))
				L.append(_l("elder", "Existem onze vilas no mundo de Akari. Todas vivem sob o mesmo céu, mas há muito tempo não trocamos lanternas."))
				L.append(_l("elder", "Leve estas lanternas da amizade a cada uma delas. O portão sul da vila está aberto para você."))
				L.append(_l("ren", "Uma jornada pelo mundo todo? Pode deixar, Ancião!"))
				L.append(_l("sign", "Dica: o Mapa Global fica no menu de pausa. Nos portos, você pode pegar barcos para as ilhas."))
				end = func():
					Game.journey_started = true
					Game.toast.emit("Nova missão: Jornada das Lanternas!", "fire")
					Audio.play_sfx("jingle")
					Game._changed()
			elif Game.journey_done:
				L.append(_l("elder", "O Viajante das Lanternas voltou! A vila inteira conta as suas histórias, Ren."))
				L.append(_l("elder", "Selos do Mundo: %d de 6. Pergaminhos: %d de 5." % [Game.world_seals.size(), Game.scrolls_count()]))
			elif Game.delivered.size() >= Game.JOURNEY_VILLAGES:
				L.append(_l("elder", "Onze vilas... e todas acenderam a sua lanterna. Consegue sentir? O mundo inteiro está um pouco mais iluminado."))
				L.append(_l("elder", "A partir de hoje, você não é apenas um genin de Torogakure. Você é o Viajante das Lanternas."))
				L.append(_l("sign", "Parabéns! Você completou Lanterna Shinobi. Obrigado por jogar!"))
				end = func():
					Game.journey_done = true
					Game.toast.emit("Título: Viajante das Lanternas", "fire")
					Audio.play_sfx("jingle")
					Game._changed()
			else:
				L.append(_l("elder", "Você já levou lanternas a %d das 11 vilas. O mundo é grande, Ren!" % Game.delivered.size()))
				L.append(_l("elder", "Lembre-se: os barcos dos portos levam às ilhas das Marés, das Pérolas e ao Vulcão Rubro."))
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
			if Game.journey_started:
				L.append(_l("guard1", "O portão sul está aberto para você, Ren. Boa viagem pelo mundo de Akari!"))
			elif Game.stage == S.FESTIVAL:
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
