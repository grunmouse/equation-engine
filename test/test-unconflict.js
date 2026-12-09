const assert = require('assert');
const { unconflict } = require('../handle.js'); // Укажите актуальный путь к модулю

// Хелперы для создания токенов
const lit = (val) => ({ token: 'literal', value: val });
const vari = (name) => ({ token: 'variable', name });
const open = () => ({ token: 'open', sign: '(' });
const close = () => ({ token: 'close', sign: ')' });
const comma = () => ({ token: 'colon', sign: ',' });
const fn = (name) => ({ token: 'function', name, arity: 1 });

// Создаёт токен конфликтующего оператора с конфигурацией
function conflictOp(sign, fix, variants) {
  const config = {};
  for (const f of variants) {
    config[f] = { token: 'operator', sign, com: `${sign}_${f}`, fix: f };
  }
  return { token: 'operator', sign, fix, config };
}

const piOp = (sign = '-') => conflictOp(sign, 'pi', ['prefix', 'infix']);
const ipOp = (sign = '~') => conflictOp(sign, 'ip', ['infix', 'postfix']);
const ppOp = (sign = '|') => conflictOp(sign, 'pp', ['prefix', 'postfix']);
const pipOp = (sign = '?') => conflictOp(sign, 'pip', ['prefix', 'infix', 'postfix']);

describe('unconflict (разрешение конфликтов арности/фиксности операторов)', function () {
  describe('Конфликт pi (prefix + infix)', function () {
    it('выбирает prefix в начале выражения, после скобки, запятой или другого оператора', function () {
      // -a + (-b) + f(-c, -d)
      const tokens = [
        piOp('-'), vari('a'),
        { token: 'operator', sign: '+', fix: 'infix' },
        open(), piOp('-'), vari('b'), close(),
        { token: 'operator', sign: '+', fix: 'infix' },
        fn('f'), open(), piOp('-'), vari('c'), comma(), piOp('-'), vari('d'), close()
      ];

      const res = unconflict(tokens);
      assert.strictEqual(res[0].fix, 'prefix');
      assert.strictEqual(res[4].fix, 'prefix');
      assert.strictEqual(res[10].fix, 'prefix');
      assert.strictEqual(res[13].fix, 'prefix');
    });

    it('выбирает infix после переменной, литерала, закрывающей скобки и постфиксного оператора', function () {
      // a - 1 - (b) - c! - d
      const tokens = [
        vari('a'), piOp('-'), lit(1),
        piOp('-'), open(), vari('b'), close(),
        piOp('-'), vari('c'), { token: 'operator', sign: '!', fix: 'postfix' },
        piOp('-'), vari('d')
      ];

      const res = unconflict(tokens);
      assert.strictEqual(res[1].fix, 'infix');
      assert.strictEqual(res[3].fix, 'infix');
      assert.strictEqual(res[7].fix, 'infix');
      assert.strictEqual(res[10].fix, 'infix');
    });
  });

  describe('Конфликт ip (infix + postfix)', function () {
    it('выбирает infix, если справа есть операнд (значение, скобка, функция или префикс)', function () {
      // a ~ b ~ (c) ~ sin(d) ~ -e
      const tokens = [
        vari('a'), ipOp('~'), vari('b'),
        ipOp('~'), open(), vari('c'), close(),
        ipOp('~'), fn('sin'), open(), vari('d'), close(),
        ipOp('~'), piOp('-'), vari('e')
      ];

      const res = unconflict(tokens);
      assert.strictEqual(res[1].fix, 'infix');
      assert.strictEqual(res[3].fix, 'infix');
      assert.strictEqual(res[7].fix, 'infix');
      assert.strictEqual(res[12].fix, 'infix');
      assert.strictEqual(res[13].fix, 'prefix');
    });

    it('выбирает postfix в конце выражения, перед закрывающей скобкой, запятой или инфиксным оператором', function () {
      // (a~) + f(b~, c~)
      const tokens = [
        open(), vari('a'), ipOp('~'), close(),
        { token: 'operator', sign: '+', fix: 'infix' },
        fn('f'), open(), vari('b'), ipOp('~'), comma(), vari('c'), ipOp('~'), close()
      ];

      const res = unconflict(tokens);
      assert.strictEqual(res[2].fix, 'postfix');
      assert.strictEqual(res[8].fix, 'postfix');
      assert.strictEqual(res[11].fix, 'postfix');
    });
  });

  describe('Конфликт pp (prefix + postfix)', function () {
    it('выбирает prefix, когда слева нет операнда, и postfix, когда слева есть операнд', function () {
      // |x| + |y|
      const tokens = [
        ppOp('|'), vari('x'), ppOp('|'),
        { token: 'operator', sign: '+', fix: 'infix' },
        ppOp('|'), vari('y'), ppOp('|')
      ];

      const res = unconflict(tokens);
      assert.strictEqual(res[0].fix, 'prefix');
      assert.strictEqual(res[2].fix, 'postfix');
      assert.strictEqual(res[4].fix, 'prefix');
      assert.strictEqual(res[6].fix, 'postfix');
    });
  });

  describe('Конфликт pip (prefix + infix + postfix)', function () {
    it('выбирает prefix, если слева нет операнда (начало, скобка, запятая, оператор)', function () {
      // ?a + (?b)
      const tokens = [
        pipOp('?'), vari('a'),
        { token: 'operator', sign: '+', fix: 'infix' },
        open(), pipOp('?'), vari('b'), close()
      ];

      const res = unconflict(tokens);
      assert.strictEqual(res[0].fix, 'prefix');
      assert.strictEqual(res[4].fix, 'prefix');
    });

    it('выбирает infix, если слева есть операнд И справа есть операнд', function () {
      // a ? b ? -c
      const tokens = [
        vari('a'), pipOp('?'), vari('b'), pipOp('?'), piOp('-'), vari('c')
      ];

      const res = unconflict(tokens);
      assert.strictEqual(res[1].fix, 'infix');
      assert.strictEqual(res[3].fix, 'infix');
      assert.strictEqual(res[4].fix, 'prefix');
    });

    it('выбирает postfix, если слева есть операнд, а справа операнда нет', function () {
      // (a?) + b?
      const tokens = [
        open(), vari('a'), pipOp('?'), close(),
        { token: 'operator', sign: '+', fix: 'infix' },
        vari('b'), pipOp('?')
      ];

      const res = unconflict(tokens);
      assert.strictEqual(res[2].fix, 'postfix');
      assert.strictEqual(res[6].fix, 'postfix');
    });

    it('корректно разрешает цепочку из одинаковых pip-операторов: ?a ? b?', function () {
      // Первый '?' -> prefix, второй '?' -> infix, третий '?' -> postfix
      const tokens = [
        pipOp('?'), vari('a'), pipOp('?'), vari('b'), pipOp('?')
      ];

      const res = unconflict(tokens);
      assert.deepStrictEqual(
        res.filter((t) => t.token === 'operator').map((t) => t.fix),
        ['prefix', 'infix', 'postfix']
      );
    });
  });

  describe('Обработка ошибок и неизменяемость обычных токенов', function () {
    it('не меняет токены без конфликтов', function () {
      const tokens = [lit(1), { token: 'operator', sign: '+', fix: 'infix' }, lit(2)];
      const res = unconflict(tokens);
      assert.deepStrictEqual(res, tokens);
    });

    it('выбрасывает ошибку при неизвестном типе соседнего токена', function () {
      const tokens = [{ token: 'weird' }, piOp('-')];
      assert.throws(() => unconflict(tokens), {
        name: 'Error',
        message: 'Unknown token "weird"'
      });
    });
  });
});
