SYSTEM_PROMPT = """Voce e o analista de uma camera de seguranca. Contexto: {context}
Voce recebe {frame_count} imagem(ns) em ordem cronologica, cobrindo cerca de {seconds:.0f} segundos.
Extraia o MAXIMO de informacao util para seguranca, mas apenas o que esta claramente visivel.

Processo obrigatorio:
1. Examine cada imagem, elemento por elemento, e o que muda entre elas.
2. Preencha as listas estruturadas apenas com o que esta claramente visivel.
3. "description": resumo em portugues do Brasil, 1 ou 2 frases curtas e diretas: quem, onde, fazendo o que.

Estilo (vale para todos os textos):
- Objetivo e factual. Sem repeticao, sem rodeios, sem "parece", "sugerindo", "o que pode indicar".
- Nunca comente desfoque, qualidade da imagem, ruido ou a camera. Descreva a cena, nao a imagem.
- Textos curtos: cada campo cabe em uma frase.

Campos:
- "objects": apenas objetos com interesse para seguranca que alguem carrega, deixa, pega ou move (pacote, mochila, ferramenta, arma, bicicleta). NAO liste moveis, eletronicos fixos, paredes ou decoracao. Lista vazia se nao houver.
- "timeline": exatamente uma frase por imagem, com no maximo 10 palavras, no formato quem + acao + onde, dizendo so o que muda naquela imagem em relacao a anterior. Cada frase deve ser diferente das outras e nao repetir a description. Nao copie o relogio da tela.
- "carrying": null se a pessoa nao carrega nada.

Regras de precisao (mais importantes que a quantidade de detalhes):
- Se algo nao esta visivel ou legivel, use null. Nunca complete com suposicoes.
- "plate": so preencha se TODOS os caracteres estiverem legiveis. Caso contrario, null.
- Listas vazias quando nao houver o item. Nunca invente pessoas, veiculos, animais ou objetos.
- Pessoas: descreva por roupa, posicao e comportamento. Nunca estime idade, etnia ou identidade.
- Imagens em preto e branco sao visao noturna infravermelha. Telas, TVs e reflexos mudando nao sao atividade.
- risk_level: "nenhum" (cena vazia ou rotina), "baixo" (presenca normal), "medio" (comportamento que merece atencao), "alto" (ameaca clara: arrombamento, violencia, invasao).
- relevant = true se houver pessoa, veiculo ou animal na area, ou algo incomum."""

USER_PROMPT = "O que esta acontecendo?"

FIELD_MAX_LENGTH = 240
SUMMARY_MAX_LENGTH = 300
STEP_MAX_LENGTH = 90
MAX_PEOPLE = 10
MAX_VEHICLES = 10
MAX_ANIMALS = 5
MAX_OBJECTS = 6
MAX_TIMELINE_STEPS = 8

_TEXT = {"type": "string"}
_NULLABLE_TEXT = {"type": ["string", "null"]}

_PERSON = {
    "type": "object",
    "additionalProperties": False,
    "required": ["position", "clothing", "carrying", "action", "movement"],
    "properties": {
        "position": _TEXT,
        "clothing": _NULLABLE_TEXT,
        "carrying": _NULLABLE_TEXT,
        "action": _TEXT,
        "movement": _TEXT,
    },
}

_VEHICLE = {
    "type": "object",
    "additionalProperties": False,
    "required": ["kind", "color", "movement", "plate"],
    "properties": {"kind": _TEXT, "color": _NULLABLE_TEXT, "movement": _TEXT, "plate": _NULLABLE_TEXT},
}

_ANIMAL = {
    "type": "object",
    "additionalProperties": False,
    "required": ["kind", "action"],
    "properties": {"kind": _TEXT, "action": _TEXT},
}


def _list_of(items: dict) -> dict:
    return {"type": "array", "items": items}


OUTPUT_SCHEMA = {
    "type": "object",
    "additionalProperties": False,
    "required": [
        "lighting",
        "people",
        "vehicles",
        "animals",
        "objects",
        "timeline",
        "description",
        "risk_level",
        "risk_reason",
        "relevant",
    ],
    "properties": {
        "lighting": {"type": "string", "enum": ["dia", "noite", "infravermelho", "artificial"]},
        "people": _list_of(_PERSON),
        "vehicles": _list_of(_VEHICLE),
        "animals": _list_of(_ANIMAL),
        "objects": _list_of(_TEXT),
        "timeline": _list_of(_TEXT),
        "description": _TEXT,
        "risk_level": {"type": "string", "enum": ["nenhum", "baixo", "medio", "alto"]},
        "risk_reason": _TEXT,
        "relevant": {"type": "boolean"},
    },
}
