class_name Cat
## Categorias de alvo (bit flags). Armas declaram quais categorias atingem.

const LAND := 1
const AIR := 2
const SEA := 4
const BUILDING := 8
const MISSILE := 16
const ALL := LAND | AIR | SEA | BUILDING | MISSILE
const SURFACE := LAND | SEA | BUILDING

const _NAMES := { "land": LAND, "air": AIR, "sea": SEA, "building": BUILDING, "missile": MISSILE }


static func from_names(names: Array) -> int:
	var mask := 0
	for n in names:
		mask |= int(_NAMES.get(n, 0))
	return mask


static func of_domain(domain: String) -> int:
	return int(_NAMES.get(domain, LAND))
