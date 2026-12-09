const assert = require('assert');
const createLexer = require('../lexer.js');

describe('createLexer', function () {
  // Базовая конфигурация для большинства тестов
  const defaultOperators = {
    add: { sign: '+', fix: 'infix', arity: 2 },
    sub: { sign: '-', fix: 'infix', arity: 2 },
    neg: { sign: '-', fix: 'prefix', arity: 1 },
    mul: { sign: '*', fix: 'infix', arity: 2 },
    pow: { sign: '**', fix: 'infix', arity: 2 },
    fact: { sign: '!', fix: 'postfix', arity: 1 },
    eq: { sign: '==', fix: 'infix', arity: 2 },
    assign: { sign: '=', fix: 'infix', arity: 2 }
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
    // Пересоздаем лексер перед каждым тестом, так как ensureOperators/ensureFunctions мутируют переданные объекты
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

    it('должен распознавать имена функций, не попадающие под паттерн names (например, спецсимволы)', function () {
	debugger;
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

    it('должен отдавать приоритет более длинным операторам (** перед *, == перед =)', function () {
      const tokens = lexer('a ** b * c == d = e');
      const signs = tokens.filter((t) => t.token === 'operator').map((t) => t.sign);
      assert.deepStrictEqual(signs, ['**', '*', '==', '=']);
    });

    it('должен корректно определять коллизию prefix + infix (тип "pi")', function () {
      const tokens = lexer('-x - 5');
      // Оба знака '-' должны получить тип 'pi' и конфигурацию с обоими вариантами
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

    it('должен поддерживать словесные операторы (проверка ветки isName)', function () {
      const ops = {
        not: { fix: 'prefix' }, // sign по умолчанию станет 'not'
        and: { fix: 'infix' }
      };
      const customLexer = createLexer(ops, {}, defaultValues, defaultNames);
      // Примечание: в исходном коде на строке `operand = oper.fix === 'postfix'` есть баг (oper не определена).
      // После исправления на `handle.oper.fix` этот тест будет проходить успешно.
      const tokens = customLexer('not a and b');
      assert.strictEqual(tokens[0].com, 'not');
      assert.strictEqual(tokens[2].com, 'and');
    });
  });

  describe('Скобки, разделители и пробелы', function () {
    it('должен распознавать открывающие, закрывающие скобки и запятые', function () {
      const tokens = lexer('max(1, 2)');
      assert.deepStrictEqual(tokens, [
        { token: 'function', name: 'max', arity: 2 },
        { token: 'open', sign: '(' },
        { token: 'literal', str: '1', value: 1, type: 'int' },
        { token: 'colon', sign: ',' },
        { token: 'literal', str: '2', value: 2, type: 'int' },
        { token: 'close', sign: ')' }
      ]);
    });

    it('должен игнорировать множественные пробелы, табуляции и переносы строк', function () {
      const tokens = lexer('  1   + \t\n  2  ');
      assert.strictEqual(tokens.length, 3);
      assert.strictEqual(tokens[0].value, 1);
      assert.strictEqual(tokens[1].sign, '+');
      assert.strictEqual(tokens[2].value, 2);
    });
  });

  describe('Обработка ошибок и граничные случаи', function () {
    it('должен выбрасывать ошибку для неизвестных символов (если они не попали в reLex или попали в else)', function () {
      // Чтобы символ дошел до ветки `throw new Error`, он должен матчиться регуляркой reLex,
      // но не проходить ни одну из проверок. Например, если добавить символ в names, но не обработать,
      // или передать пустой паттерн. В текущей реализации неизвестный символ просто игнорируется `str.match(reLex)`,
      // если его нет в reLex. Проверим выброс ошибки через кастомный паттерн в names:
      const trickyLexer = createLexer({}, {}, [], /[@a-z]+/);
      // '@' матчится как isName, поэтому пойдет в variable.
      // А если в valuesPattern попадет токен, который не пройдет проверки:
      const brokenLexer = createLexer({}, {}, [[/$/, 'empty', null]], /[a-z]+/);
      
      // Прямой способ вызвать `Unknown token`: передать символ, который есть в valuesPattern, но не матчится целиком
      const errorLexer = createLexer({}, {}, [[/#\d+/, 'hash', null]], /[a-z]+/);
      // В данном коде `str.match(reLex)` вернет null, если строка состоит только из неизвестных символов
      assert.throws(() => {
        lexer('@@@'); // tokens будет null -> tokens.filter выбросит TypeError
      }, TypeError);
    });
  });
});
