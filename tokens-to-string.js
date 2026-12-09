const IDENTIFIER_CHAR_RE = /[a-zA-Z0-9_]/;

function isIdentifierChar(ch) {
	return ch !== undefined && IDENTIFIER_CHAR_RE.test(ch);
}

function getTokenText(tok) {
	switch (tok.token) {
		case 'literal':
			return tok.str !== undefined ? tok.str : String(tok.value);
		case 'variable':
		case 'function':
			return tok.name;
		case 'operator':
		case 'open':
		case 'close':
		case 'colon':
			return tok.sign;
		default:
			return tok.sign || '';
	}
}

function needsSpaceBetween(prev, prevText, curr, currText) {
	if (!prevText || !currText) {
		return false;
	}

	// 1. Вокруг бинарных инфиксных операторов всегда ставим пробелы: "a + b"
	if ((prev.token === 'operator' && prev.fix === 'infix') ||
		(curr.token === 'operator' && curr.fix === 'infix')) {
		return true;
	}

	// 2. После запятой ставим пробел: "max(a, b)"
	if (prev.token === 'colon') {
		return true;
	}

	// 3. Перед запятой и закрывающей скобкой пробел не нужен
	if (curr.token === 'colon' || curr.token === 'close') {
		return false;
	}

	// 4. Перед "(": пробел нужен только после буквенного префиксного оператора ("not (a)"),
	// но не нужен после функции ("sin(a)") или символьного оператора ("-(a)")
	if (curr.token === 'open') {
		return prev.token === 'operator' &&
			prev.fix === 'prefix' &&
			isIdentifierChar(prevText[prevText.length - 1]);
	}

	// 5. Сразу после "(" пробел не нужен: "(a + b)"
	if (prev.token === 'open') {
		return false;
	}

	const prevLast = prevText[prevText.length - 1];
	const currFirst = currText[0];

	// 6. Защита от склейки двух идентификаторов/чисел (например, "not x" или "5 deg")
	if (isIdentifierChar(prevLast) && isIdentifierChar(currFirst)) {
		return true;
	}

	// 7. Защита от склейки двух соседних символьных операторов (например, "- -x" или "a! == b")
	if (prev.token === 'operator' && curr.token === 'operator') {
		if (!isIdentifierChar(prevLast) && !isIdentifierChar(currFirst)) {
			return true;
		}
	}

	return false;
}

function tokensToString(tokens) {
	if (!tokens || tokens.length === 0) {
		return '';
	}

	let result = '';

	for (let i = 0; i < tokens.length; i++) {
		const curr = tokens[i];
		const currText = getTokenText(curr);

		if (i > 0) {
			const prev = tokens[i - 1];
			const prevText = getTokenText(prev);

			if (needsSpaceBetween(prev, prevText, curr, currText)) {
				result += ' ';
			}
		}

		result += currText;
	}

	return result;
}

module.exports = tokensToString;
