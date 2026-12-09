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
      assert.deepStrictEqual(tokens, [
        { token: 'literal', str: '42', value: 42, type: 'int' },
        { token: 'literal', str: '3.14', value: 3.14, type: 'float' }
      ]);
    });

    it('должен превращать значение в variable, если функция парсинга возвращает объект с token: "variable"', function () {
      const tokens = lexer('PI');
      assert.deepStrictEqual(tokens, [
        { token: 'variable', name: 'Math.PI' }
      ]);
    });
  });

  describe('Переменные и функции', function () {
    it('должен распознавать имена переменных', function () {
      const tokens = lexer('x y_1 _temp');
      assert.deepStrictEqual(tokens, [
        { token: 'variable', name: 'x' },
        { token: 'variable', name: 'y_1' },
        { token: 'variable', name: '_temp' }
      ]);
    });

    it('должен распознавать функции и проставлять им arity по умолчанию', function () {
      const tokens = lexer('sin max rand');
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
});
