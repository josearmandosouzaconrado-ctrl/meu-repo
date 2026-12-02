#!/usr/bin/env python3
"""
Junta TODOS os modelos num único arquivo do Blockbench: colecao_ww2.bbmodel

  Fila de trás:  Tiger I (Alemanha)  |  Sherman M4A3 (EUA)
  Fila da frente: soldado + fuzil de cada país (Alemanha, Reino Unido, EUA)

Cada modelo vira um grupo separado (dá para esconder, mover ou exportar sozinho).
Uso:  python3 gerar_colecao.py
"""
import copy

import gerar_modelos as gm
import gerar_alemao_tiger as ga
import gerar_americano_sherman as gu
from gerar_modelos import Bone

DENS = {"soldado": 4, "fuzil": 6, "tanque": 2}


def deslocar(bone, d, prefixo, dens):
    """Cópia do grupo, deslocada por d=(dx,dy,dz), com nomes prefixados."""
    dx, dy, dz = d
    novo = Bone(f"{prefixo}_{bone.name}", [bone.origin[0] + dx, bone.origin[1] + dy, bone.origin[2] + dz])
    for c in bone.cubes:
        n = copy.copy(c)
        n.frm = [c.frm[0] + dx, c.frm[1] + dy, c.frm[2] + dz]
        n.to = [c.to[0] + dx, c.to[1] + dy, c.to[2] + dz]
        if c.pivot:
            n.pivot = [c.pivot[0] + dx, c.pivot[1] + dy, c.pivot[2] + dz]
        if hasattr(c, "centro"):
            n.centro = (c.centro[0] + dx, c.centro[1] + dy, c.centro[2] + dz)
        n.dens = dens
        novo.cubes.append(n)
    novo.children = [deslocar(f, d, prefixo, dens) for f in bone.children]
    return novo


def montar():
    itens = [
        # (grupo, modelo, posição, prefixo, tipo)
        ("alemanha", ga.modelo_tiger(), (-48, 0, 0), "tiger", "tanque"),
        ("eua", gu.modelo_sherman(), (44, 0, 0), "sherman", "tanque"),
        ("alemanha", ga.modelo_soldado_alemao(), (-50, 0, -112), "alemao", "soldado"),
        ("alemanha", ga.modelo_kar98k(), (-37, 0, -112), "kar98k", "fuzil"),
        ("reino_unido", gm.modelo_soldado(), (-6, 0, -112), "britanico", "soldado"),
        ("reino_unido", gm.modelo_rifle(), (7, 0, -112), "lee_enfield", "fuzil"),
        ("eua", gu.modelo_soldado_americano(), (38, 0, -112), "americano", "soldado"),
        ("eua", gu.modelo_garand(), (51, 0, -112), "garand", "fuzil"),
    ]
    paises = {"alemanha": Bone("alemanha", [0, 0, 0]), "reino_unido": Bone("reino_unido", [0, 0, 0]),
              "eua": Bone("eua", [0, 0, 0])}
    for pais, modelo, pos, prefixo, tipo in itens:
        paises[pais].children.append(deslocar(modelo, pos, prefixo, DENS[tipo]))
    return Bone("colecao_ww2", [0, 0, 0], children=list(paises.values()))


def main():
    (gm.SAIDA / "previas").mkdir(exist_ok=True)
    raiz = montar()
    cubos, tex, pos = gm.exportar_bbmodel(raiz, "colecao_ww2", "colecao_ww2.bbmodel", dens=2,
                                          caixa_visivel=(12, 5, 12))
    gm.renderizar(cubos, tex, pos, yaw=-28, pitch=24, largura=1800, altura=1200, arquivo="colecao_ww2.png",
                  margem=1.04)
    gm.renderizar(cubos, tex, pos, yaw=152, pitch=24, largura=1800, altura=1200, arquivo="colecao_ww2_tras.png",
                  margem=1.04)


if __name__ == "__main__":
    main()
