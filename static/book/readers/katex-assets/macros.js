

function pairedDelimiter(open, close) {
  return (ctx) => {
    const next = ctx.future()
    if (next && next.text === "*") {
      ctx.popToken()
      return `\\left${open}#1\\right${close}`
    }
    return `${open}#1${close}`
  }
}

function keepArg(index, count) {
  return (ctx) => {
    const args = ctx.consumeArgs(count)
    ctx.pushTokens(args[index])
    return ""
  }
}

window.__tldaKatexMacros = {
  "\\qq": "\\quad\\text{#1}\\quad",
  "\\qqtext": "\\quad\\text{#1}\\quad",
  "\\qwhere": "\\quad\\text{where}\\quad",
  "\\qfor": "\\quad\\text{for}\\quad",
  "\\qand": "\\quad\\text{and}\\quad",
  "\\qor": "\\quad\\text{or}\\quad",
  "\\qthen": "\\quad\\text{then}\\quad",
  "\\qif": "\\quad\\text{if}\\quad",
  "\\qelse": "\\quad\\text{else}\\quad",
  "\\qotherwise": "\\quad\\text{otherwise}\\quad",
  "\\qgiven": "\\quad\\text{given}\\quad",
  "\\qall": "\\quad\\text{for all}\\quad",
  "\\qsince": "\\quad\\text{since}\\quad",
  "\\qlet": "\\quad\\text{let}\\quad",
  "\\qimplies": "\\quad\\Rightarrow\\quad",
  "\\qas": "\\quad\\text{as}\\quad",
  "\\qc": ",",

  "\\qty": (ctx) => {
    const next = ctx.future()
    if (next && next.text === "{") {
      return "\\left\\{#1\\right\\}"
    }
    return ""
  },
  "\\abs": "\\left|#1\\right|",
  "\\norm": "\\left\\|#1\\right\\|",
  "\\eval": "\\left.#1\\right|",
  "\\order": "\\mathcal{O}\\left(#1\\right)",
  "\\dv": "\\frac{d#1}{d#2}",
  "\\pdv": "\\frac{\\partial #1}{\\partial #2}",
  "\\fdv": "\\frac{\\delta #1}{\\delta #2}",
  "\\bra": "\\left\\langle #1\\right|",
  "\\ket": "\\left|#1\\right\\rangle",
  "\\braket": "\\left\\langle #1\\middle|#2\\right\\rangle",
  "\\expval": "\\left\\langle #1\\right\\rangle",
  "\\ev": "\\left\\langle #1\\right\\rangle",
  "\\comm": "\\left[#1,\\,#2\\right]",
  "\\acomm": "\\left\\{#1,\\,#2\\right\\}",
  "\\vb": "\\mathbf{#1}",
  "\\vbu": "\\hat{#1}",
  "\\grad": "\\nabla",
  "\\curl": "\\nabla\\times",
  "\\cross": "\\times",
  "\\rmse": "\\operatorname{rmse}",
  "\\MSE": "\\operatorname{MSE}",
  "\\class": keepArg(1, 2),
  "\\tr": "\\operatorname{Tr}",
  "\\Tr": "\\operatorname{Tr}",
  "\\rank": "\\operatorname{rank}",
  "\\diag": "\\operatorname{diag}",
  "\\sgn": "\\operatorname{sgn}",

  "\\E": "\\operatorname{E}",
  "\\P": "\\operatorname{P}",
  "\\V": "\\operatorname{V}",
  "\\Var": "\\operatorname{V}",
  "\\Cov": "\\operatorname{Cov}",
  "\\CATE": "\\operatorname{CATE}",
  "\\RMSE": "\\operatorname{RMSE}",
  "\\sd": "\\operatorname{sd}",
  "\\bias": "\\operatorname{bias}",
  "\\argmin": "\\operatorname{argmin}",
  "\\invlogit": "\\operatorname{logit}^{-1}",
  "\\hVar": "\\widehat{\\operatorname{V}}",
  "\\texttip": keepArg(0, 2),
  "\\mathtip": keepArg(0, 2),

  "\\p": pairedDelimiter("(", ")"),
  "\\sb": pairedDelimiter("[", "]"),
  "\\cb": pairedDelimiter("\\{", "\\}"),
  "\\pp": "\\left(#1\\right)",
  "\\sbb": "\\left[#1\\right]",
  "\\cbb": "\\left\\{#1\\right\\}",
}
