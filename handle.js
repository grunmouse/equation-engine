function tokenType(token) {
	if (!token) {
		return 'none';
	}
	if (token.token === 'operator') {
		return token.fix;
	}
	if (token.token === 'literal' || token.token === 'variable') {
		return 'value';
	}
	return token.token;
}

// Проверяет, завершился ли слева операнд
function hasLeftOperand(prev) {
	const type = tokenType(prev);
	switch (type) {
		case 'value':
		case 'close':
		case 'postfix':
			return true;
		case 'none':
		case 'open':
		case 'colon':
		case 'infix':
		case 'prefix':
			return false;
		default:
			throw new Error(`Unknown token "${type}"`);
	}
}

// Проверяет, начинается ли справа новый операнд
function hasRightOperand(next) {
	const type = tokenType(next);
	switch (type) {
		case 'value':
		case 'open':
		case 'function':
		case 'prefix':
		case 'pi':  // справа может стоять неразрешённый унарный префикс (например, a + -b)
		case 'pp':
		case 'pip':
			return true;
		case 'none':
		case 'close':
		case 'colon':
		case 'infix':
		case 'postfix':
		case 'ip':
			return false;
		default:
			throw new Error(`Unknown token "${type}"`);
	}
}

function unconflict(tokens) {
	for (let i = 0; i < tokens.length; ++i) {
		const token = tokens[i];
		if (token.token === 'operator') {
			const prev = tokens[i - 1];
			const next = tokens[i + 1];
			let doFix;

			if (token.fix === 'pi') {
				doFix = hasLeftOperand(prev) ? 'infix' : 'prefix';
				tokens[i] = { ...token.config[doFix] };
			}
			else if (token.fix === 'ip') {
				doFix = hasRightOperand(next) ? 'infix' : 'postfix';
				tokens[i] = { ...token.config[doFix] };
			}
			else if (token.fix === 'pp') {
				doFix = hasLeftOperand(prev) ? 'postfix' : 'prefix';
				tokens[i] = { ...token.config[doFix] };
			}
			else if (token.fix === 'pip') {
				if (!hasLeftOperand(prev)) {
					doFix = 'prefix';
				} else {
					doFix = hasRightOperand(next) ? 'infix' : 'postfix';
				}
				tokens[i] = { ...token.config[doFix] };
			}
			
			if(token.span && tokens[i] !== token){
				tokens[i].span = token.span;
			}
		}
	}

	return tokens;
}

module.exports = {
	unconflict
};
