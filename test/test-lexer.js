const assert = require('assert');
const createLexer = require('../lexer.js');


// Вспомогательная функция для проверки подмножества свойств (игнорирует лишние поля)
function assertContainsSubset(actual, expected) {
	assert.strictEqual(actual.length, expected.length, 'Длина массивов токенов не совпадает');

	expected.forEach((expObj, index) => {
		const actObj = actual[index];
		for (const [key, value] of Object.entries(expObj)) {
			assert.deepStrictEqual(
				actObj[key],
				value,
				`Ошибка в токене [${index}], поле "${key}"`
			);
		}
	});
}

describe('createLexer и prepareLexer', function () {
	const defaultOperators = {
		add: { sign: '+', fix: 'infix', arity: 2 },
		sub: { sign: '-', fix: 'infix', arity: 2 },
		neg: { sign: '-', fix: 'prefix', arity: 1 },
		mul: { sign: '*', fix: 'infix', arity: 2 },
		pow: { sign: '**', fix: 'infix', arity: 2 },
		fact: { sign: '!', fix: 'postfix', arity: 1 },
		eq: { sign: '==', fix: 'infix', arity: 2 },
		assign: { sign: '=', fix: 'infix', arity: 2 },
		bitOr: { sign: '|', fix: 'infix', arity: 2 }
	};

	const defaultFunctions = {
		sin: { arity: 1 },
		max: { arity: 2 },
		rand: {} // arity должно стать 1 по умолчанию
	};

	const defaultValues = [
		[/\d+\.\d+/, 'float', parseFloat],
		[/\d+/, 'int', (v) => parseInt(v, 10)],
		[/PI/, 'const', () => ({ token: 'variable', name: 'Math.PI' })]
	];

	const defaultNames = /[a-zA-Z_][a-zA-Z0-9_]*/;

	let lexer;

	beforeEach(function () {
		const ops = JSON.parse(JSON.stringify(defaultOperators));
		const funcs = JSON.parse(JSON.stringify(defaultFunctions));
		lexer = createLexer(ops, funcs, defaultValues, defaultNames);
	});

	describe('Литералы и значения (values)', function () {
		it('должен распознавать целые числа и числа с плавающей точкой', function () {
			const tokens = lexer('42 3.14');
			tokens.forEach(t=>{delete t.index});
			assert.deepStrictEqual(tokens, [
				{ token: 'literal', str: '42', value: 42, type: 'int' },
				{ token: 'literal', str: '3.14', value: 3.14, type: 'float' }
			]);
		});

		it('должен превращать значение в variable, если функция парсинга возвращает объект с token: "variable"', function () {
			const tokens = lexer('PI');
			tokens.forEach(t=>{delete t.index});
			assert.deepStrictEqual(tokens, [
				{ token: 'variable', name: 'Math.PI' }
			]);
		});
	});

	describe('Переменные и функции', function () {
		it('должен распознавать имена переменных', function () {
			const tokens = lexer('x y_1 _temp');
			tokens.forEach(t=>{delete t.index});
			assert.deepStrictEqual(tokens, [
				{ token: 'variable', name: 'x' },
				{ token: 'variable', name: 'y_1' },
				{ token: 'variable', name: '_temp' }
			]);
		});

		it('должен распознавать функции и проставлять им arity по умолчанию', function () {
			const tokens = lexer('sin max rand');
			tokens.forEach(t=>{delete t.index});
			assert.deepStrictEqual(tokens, [
				{ token: 'function', name: 'sin', arity: 1 },
				{ token: 'function', name: 'max', arity: 2 },
				{ token: 'function', name: 'rand', arity: 1 }
			]);
		});

		it('должен распознавать имена функций из спецсимволов (не попадающих под names)', function () {
			const customLexer = createLexer({}, { '∑': { arity: 2 } }, defaultValues, defaultNames);
			const tokens = customLexer('∑(1, 2)');
			assert.strictEqual(tokens[0].token, 'function');
			assert.strictEqual(tokens[0].name, '∑');
		});
	});

	describe('Операторы', function () {
		it('должен распознавать простые операторы (инфиксные и постфиксные)', function () {
			const tokens = lexer('a + b !');
			tokens.forEach(t=>{delete t.index});
			assert.strictEqual(tokens[0].token, 'variable');
			assert.deepStrictEqual(tokens[1], {
				token: 'operator',
				sign: '+',
				com: 'add',
				fix: 'infix',
				arity: 2
			});
			assert.strictEqual(tokens[2].token, 'variable');
			assert.deepStrictEqual(tokens[3], {
				token: 'operator',
				sign: '!',
				com: 'fact',
				fix: 'postfix',
				arity: 1
			});
		});

		it('должен поддерживать словесные операторы (проверка токенов из names)', function () {
			const ops = {
				not: { fix: 'prefix' },
				and: { fix: 'infix' }
			};
			const customLexer = createLexer(ops, {}, defaultValues, defaultNames);
			const tokens = customLexer('not a and b');
			assert.strictEqual(tokens[0].com, 'not');
			assert.strictEqual(tokens[2].com, 'and');
		});

		it('должен отдавать приоритет более длинным операторам (** перед *, == перед =)', function () {
			const tokens = lexer('a ** b * c == d = e');
			const signs = tokens.filter((t) => t.token === 'operator').map((t) => t.sign);
			assert.deepStrictEqual(signs, ['**', '*', '==', '=']);
		});

		it('должен корректно определять коллизию prefix + infix (тип "pi")', function () {
			const tokens = lexer('-x - 5');
			assert.strictEqual(tokens[0].token, 'operator');
			assert.strictEqual(tokens[0].sign, '-');
			assert.strictEqual(tokens[0].fix, 'pi');
			assert.ok(tokens[0].config.prefix);
			assert.ok(tokens[0].config.infix);
		});

		it('должен корректно определять коллизию infix + postfix (тип "ip")', function () {
			const ops = {
				opInfix: { sign: '~', fix: 'infix' },
				opPostfix: { sign: '~', fix: 'postfix' }
			};
			const customLexer = createLexer(ops, {}, defaultValues, defaultNames);
			const tokens = customLexer('x ~ y');
			assert.strictEqual(tokens[1].fix, 'ip');
			assert.ok(tokens[1].config.infix);
			assert.ok(tokens[1].config.postfix);
		});

		it('должен корректно определять коллизию prefix + postfix (тип "pp")', function () {
			const ops = {
				opPrefix: { sign: '|', fix: 'prefix' },
				opPostfix: { sign: '|', fix: 'postfix' }
			};
			const customLexer = createLexer(ops, {}, defaultValues, defaultNames);
			const tokens = customLexer('|x|');
			assert.strictEqual(tokens[0].fix, 'pp');
			assert.ok(tokens[0].config.prefix);
			assert.ok(tokens[0].config.postfix);
		});

		it('должен корректно определять тройную коллизию prefix + infix + postfix (тип "pip")', function () {
			const ops = {
				p: { sign: '?', fix: 'prefix' },
				i: { sign: '?', fix: 'infix' },
				post: { sign: '?', fix: 'postfix' }
			};
			const customLexer = createLexer(ops, {}, defaultValues, defaultNames);
			const tokens = customLexer('?x?');
			assert.strictEqual(tokens[0].fix, 'pip');
		});
	});

	describe('Скобки и произвольные константные токены (custom и prepareLexer)', function () {
		it('должен по умолчанию распознавать стандартные скобки и запятую', function () {
			const tokens = lexer('max(1, 2)');
			assertContainsSubset(tokens, [
				{ token: 'function', name: 'max', arity: 2 },
				{ token: 'open', sign: '(' },
				{ token: 'literal', str: '1', value: 1, type: 'int' },
				{ token: 'colon', sign: ',' },
				{ token: 'literal', str: '2', value: 2, type: 'int' },
				{ token: 'close', sign: ')' }
			]);
		});

		it('должен поддерживать пользовательские скобки, словесные разделители и доп. метаданные в custom', function () {
			const custom = {
				'[': { token: 'open', pair: ']', type: 'square', operand: false },
				']': { token: 'close', pair: '[', type: 'square', operand: true },
				'begin': { token: 'open', pair: 'end', operand: false },
				'end': { token: 'close', pair: 'begin', operand: true },
				';': { token: 'semicolon', operand: false }
			};
			const customLexer = createLexer(
				JSON.parse(JSON.stringify(defaultOperators)),
				JSON.parse(JSON.stringify(defaultFunctions)),
				defaultValues,
				defaultNames,
				custom
			);

			const tokens = customLexer('begin [1; 2] end');
			tokens.forEach(t=>{delete t.index});
			assert.deepStrictEqual(tokens, [
				{ token: 'open', pair: 'end', sign: 'begin' },
				{ token: 'open', pair: ']', type: 'square', sign: '[' },
				{ token: 'literal', str: '1', value: 1, type: 'int' },
				{ token: 'semicolon', sign: ';' },
				{ token: 'literal', str: '2', value: 2, type: 'int' },
				{ token: 'close', pair: '[', type: 'square', sign: ']' },
				{ token: 'close', pair: 'begin', sign: 'end' }
			]);
		});

		it('должен корректно разрешать коллизии длины между операторами и custom-токенами (|| против |)', function () {
			const custom = {
				'||': { token: 'norm', operand: false }
			};
			const customLexer = createLexer(
				JSON.parse(JSON.stringify(defaultOperators)),
				{},
				defaultValues,
				defaultNames,
				custom
			);

			const tokens = customLexer('||x | y||');
			assert.strictEqual(tokens[0].token, 'norm');
			assert.strictEqual(tokens[0].sign, '||');
			assert.strictEqual(tokens[2].token, 'operator');
			assert.strictEqual(tokens[2].sign, '|');
			assert.strictEqual(tokens[4].token, 'norm');
			assert.strictEqual(tokens[4].sign, '||');
		});

		it('должен позволять отключить стандартные скобки через prepareLexer(..., addBracket = false)', function () {
			const config = createLexer.prepareLexer({}, {}, defaultValues, defaultNames, {}, false);
			assert.strictEqual(config.custom['('], undefined);
			assert.strictEqual(config.custom[')'], undefined);
			assert.strictEqual(config.custom[','], undefined);
		});
	});

	describe('Пробелы и обработка ошибок', function () {
		it('должен возвращать пустой массив для пустой строки или строки из пробелов', function () {
			assert.deepStrictEqual(lexer(''), []);
			assert.deepStrictEqual(lexer('   \t\n  '), []);
		});

		it('должен игнорировать множественные пробелы, табуляции и переносы строк', function () {
			const tokens = lexer('  1   + \t\n  2  ');
			assert.strictEqual(tokens.length, 3);
			assert.strictEqual(tokens[0].value, 1);
			assert.strictEqual(tokens[1].sign, '+');
			assert.strictEqual(tokens[2].value, 2);
		});

		it('должен выбрасывать TypeError("Empty tokens"), если ни один токен не сматчился', function () {
			assert.throws(() => {
				lexer('@@@');
			}, {
				name: 'TypeError',
				message: 'Empty tokens'
			});
		});

		it('должен выбрасывать TypeError("Unknown token ..."), если токен сматчился регуляркой, но не прошел классификацию', function () {
			assert.throws(() => {
				const lookaheadLexer = createLexer({}, {}, defaultValues, /foo(?=bar)/);
				lookaheadLexer('foobar');
			}, {
				name: 'TypeError',
				message: 'Unknown token foo'
			});
		});
	});
	
	describe('Ветка addSpan', function () {

		it('не добавляет span по умолчанию', function () {
			const tokens = lexer('a + b');
			tokens.forEach((t) => {
				assert.strictEqual(t.span, undefined, 'У токена не должно быть span');
			});
		});

		it('добавляет span при вызове lexer(str, true) с точными координатами', function () {
			const code = 'a + b';
			const tokens = lexer('a + b', true);
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 1,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 1 }
			});
			assert.deepStrictEqual(tokens[1].span, {
				start: 1, end: 3,
				rostr: { start: 1, end: 2 },
				token: { start: 2, end: 3 },
				tail: { start: 3, end: 3 }
			});
			assert.deepStrictEqual(tokens[2].span, {
				start: 3, end: 5,
				rostr: { start: 3, end: 4 },
				token: { start: 4, end: 5 },
				tail: { start: 5, end: 5 }
			});
		});

		it('span.token вырезает из исходной строки ровно текст токена (для всех типов токенов)', function () {
			const sources = ['x + 2.5', 'sin(x) - y!', 'max(1 , 2)', 'a==b', '[x]', 'begin end;'];
			for (const source of sources) {
				const tokens = lexer(source, true);
				tokens.forEach((t) => {
					// literal -> str, variable/function -> name, операторы и custom -> sign
					const text = t.str !== undefined ? t.str
						: (t.name !== undefined ? t.name : t.sign);
					const slice = source.slice(t.span.token.start, t.span.token.end);
					assert.strictEqual(slice, text, `Токен "${text}" в строке "${source}"`);
				});
			}
		});

		it('span внутренние границы согласованы (rostr, token, tail стыкуются и входят в общий матч)', function () {
			const source = '  x ** 2.5\nsin(y)';
			const tokens = lexer(source, true);
			let prevEnd = 0;
			tokens.forEach((t) => {
				const s = t.span;
				assert.strictEqual(s.rostr.start, s.start);
				assert.strictEqual(s.rostr.end, s.token.start);
				assert.strictEqual(s.token.end, s.tail.start);
				assert.strictEqual(s.tail.end, s.end);
				assert.ok(s.start >= prevEnd, 'span не пересекается с предыдущим');
				prevEnd = s.end;
				const whole = source.slice(s.start, s.end);
				const parts = source.slice(s.rostr.start, s.rostr.end)
					+ source.slice(s.token.start, s.token.end)
					+ source.slice(s.tail.start, s.tail.end);
				assert.strictEqual(whole, parts);
			});
		});

		it('перенос строки после токена попадает в tail', function () {
			const tokens = lexer('1\n  2', true);
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 2,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 2 }
			});
			assert.deepStrictEqual(tokens[1].span, {
				start: 2, end: 5,
				rostr: { start: 2, end: 4 },
				token: { start: 4, end: 5 },
				tail: { start: 5, end: 5 }
			});
		});

		it('концевые пробелы после последнего токена не входят в span', function () {
			const tokens = lexer('x  ', true);
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 3,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 3 }
			});
		});

		it('концевые пробелы перед финальным переносом попадают в tail', function () {
			const tokens = lexer('x  \n', true);
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 4,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 4 }
			});
		});

		it('span проставляется всем токенам, включая переменные из values (PI)', function () {
			const tokens = lexer('PI', true);
			assert.strictEqual(tokens[0].token, 'variable');
			assert.strictEqual(tokens[0].name, 'Math.PI');
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 2,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 2 },
				tail: { start: 2, end: 2 }
			});
		});

		it('span у операторов-коллизий (тип pi)', function () {
			const tokens = lexer('-x - 5', true);
			assert.strictEqual(tokens[0].fix, 'pi');
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 1,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 1 }
			});
		});

		it('можно включить span по умолчанию через createLexer(..., addingSpan = true)', function () {
			const spanLexer = createLexer(
				JSON.parse(JSON.stringify(defaultOperators)),
				JSON.parse(JSON.stringify(defaultFunctions)),
				defaultValues,
				defaultNames,
				{},
				true,
				true
			);
			const tokens = spanLexer('a');
			assert.ok(tokens[0].span, 'span должен быть по умолчанию');

			// второй аргумент перекрывает значение по умолчанию
			const noSpan = spanLexer('a', false);
			assert.strictEqual(noSpan[0].span, undefined);
		});

		it('пустая строка с включенным addSpan возвращает пустой массив', function () {
			assert.deepStrictEqual(lexer('   \n\t  ', true), []);
		});
		
		it('все строки между токенами собираются в tail предыдущего токена', function () {
			const tokens = lexer('x \n \n y', true);
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 3,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 3 } // ' \n' — один перенос и пробелы перед ними
			});
		});

		it('пробельное начало строки перед следующим токеном достаётся rostr этого токена', function () {
			const tokens = lexer('x \n \n y', true);
			assert.deepStrictEqual(tokens[1].span, {
				start: 3, end: 7,
				rostr: { start: 3, end: 6 }, // пустые строки перед y и отступ перед y на его строке
				token: { start: 6, end: 7 },
				tail: { start: 7, end: 7 }
			});
		});

		it('несколько строк: tail забирает каждую строку, rostr — отступ следующей строки', function () {
			const code = 'x\n  y\n\tz';
			const tokens = lexer(code, true);
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 2,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 2 } // '\n'
			});
			assert.deepStrictEqual(tokens[1].span, {
				start: 2, end: 6,
				rostr: { start: 2, end: 4 }, // '  ' — отступ перед y
				token: { start: 4, end: 5 },
				tail: { start: 5, end: 6 } // ' \n' — строка до переноса
			});
			assert.deepStrictEqual(tokens[2].span, {
				start: 6, end: 8,
				rostr: { start: 6, end: 7 }, // '\t' — отступ перед z
				token: { start: 7, end: 8 },
				tail: { start: 8, end: 8 }
			});
		});

		it('CRLF считается переносом строки и уходит в tail', function () {
			const tokens = lexer('x\r\n  y', true);
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 3,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 3 } // '\r\n'
			});
			assert.deepStrictEqual(tokens[1].span.rostr, { start: 3, end: 5 });
		});

		it('все строки хвоста с отступами собираются в tail (включая последнюю перед EOF)', function () {
			const tokens = lexer('x  \n  \n    ', true);
			assert.deepStrictEqual(tokens[0].span, {
				start: 0, end: 11,
				rostr: { start: 0, end: 0 },
				token: { start: 0, end: 1 },
				tail: { start: 1, end: 11 } // '  \n  \n'
			});
		});

		it('инвариант: span-ы стыкуются без дыр, переносы — только в tail, rostr не содержит \\n', function () {
			const source = 'sin(x) +\n  PI ** 2\n\tmax(1 , 2)';
			const tokens = lexer(source, true);
			let pos = 0;
			tokens.forEach((t, i) => {
				const s = t.span;
				assert.strictEqual(s.start, pos, `span токена ${i} должен начинаться ровно там, где кончился предыдущий`);
				pos = s.end;
				const rostr = source.slice(s.rostr.start, s.rostr.end);
				if (i > 0) {
					assert.strictEqual(rostr.indexOf('\n'), -1, `rostr токена ${i} не должен содержать переносы строк`);
				}
			});
			// всё, что осталось после последнего span, — только горизонтальные пробелы
			assert.match(source.slice(pos), /^[^\S\r\n]*$/);
		});
		
	});
		
	
});
