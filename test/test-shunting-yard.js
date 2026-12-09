const assert = require('assert');
const shuntingYard = require('../shunting_yard.js'); // Укажите актуальный путь к вашему модулю

// Хелперы для лаконичного создания токенов в тестах
const lit = (val) => ({ token: 'literal', value: val, str: String(val), type: 'int' });
const vari = (name) => ({ token: 'variable', name });
const op = (com, order, opts = {}) => ({ token: 'operator', com, order, ...opts });
const fn = (name, arity = 1) => ({ token: 'function', name, arity });
const open = (sign = '(') => ({ token: 'open', sign });
const close = (sign = ')') => ({ token: 'close', sign });
const comma = () => ({ token: 'colon', sign: ',' });

// Вспомогательная функция для извлечения удобного строкового/объектного представления ПОЛИЗ
function formatPoliz(tokens) {
  return tokens.map((t) => {
    if (t.token === 'literal') return t.value;
    if (t.token === 'variable') return t.name;
    if (t.token === 'operator') return t.com;
    if (t.token === 'function') return `${t.name}/${t.arity}`;
    return t.token;
  });
}

describe('shuntingYard (алгоритм сортировочной станции)', function () {
  describe('Базовые токены', function () {
    it('должен возвращать пустой массив для пустого списка токенов', function () {
      assert.deepStrictEqual(shuntingYard([]), []);
    });

    it('должен пропускать литералы и переменные напрямую в выходную очередь', function () {
      const tokens = [lit(42), vari('x')];
      const res = shuntingYard(tokens);
      assert.deepStrictEqual(formatPoliz(res), [42, 'x']);
    });
  });

  describe('Операторы, приоритеты и ассоциативность', function () {
    it('должен учитывать приоритет операторов (меньший order = выше приоритет)', function () {
      // 1 + 2 * 3 -> 1 2 3 * +
      const tokens = [
        lit(1),
        op('add', 3),
        lit(2),
        op('mul', 2),
        lit(3)
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [1, 2, 3, 'mul', 'add']);
    });

    it('должен соблюдать левую ассоциативность по умолчанию (right: false / undefined)', function () {
      // 10 - 3 - 2 -> 10 3 - 2 -
      const tokens = [
        lit(10),
        op('sub', 3),
        lit(3),
        op('sub', 3),
        lit(2)
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [10, 3, 'sub', 2, 'sub']);
    });

    it('должен соблюдать правую ассоциативность (right: true)', function () {
      // 2 ** 3 ** 2 -> 2 3 2 ** **
      const tokens = [
        lit(2),
        op('pow', 1, { right: true }),
        lit(3),
        op('pow', 1, { right: true }),
        lit(2)
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [2, 3, 2, 'pow', 'pow']);
    });

    it('должен корректно обрабатывать префиксные унарные операторы', function () {
      // -x * 2 -> x neg 2 * (при условии order(neg) < order(mul))
      const tokens = [
        op('neg', 1, { fix: 'prefix', arity: 1 }),
        vari('x'),
        op('mul', 2),
        lit(2)
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), ['x', 'neg', 2, 'mul']);
    });

    it('должен сразу отправлять постфиксные операторы в выходную очередь, выталкивая более приоритетные', function () {
      // -x! -> если neg (order: 1), fact (order: 2, postfix):
      // neg вытолкнется перед fact -> x neg fact
      const tokens = [
        op('neg', 1, { fix: 'prefix', arity: 1 }),
        vari('x'),
        op('fact', 2, { fix: 'postfix', arity: 1 })
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), ['x', 'neg', 'fact']);
    });

    it('должен оставлять менее приоритетный оператор на стеке перед постфиксным', function () {
      // a + b! -> a b fact add
      const tokens = [
        vari('a'),
        op('add', 3),
        vari('b'),
        op('fact', 1, { fix: 'postfix', arity: 1 })
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), ['a', 'b', 'fact', 'add']);
    });
  });

  describe('Скобки', function () {
    it('должен менять порядок вычислений с помощью скобок', function () {
      // (1 + 2) * 3 -> 1 2 + 3 *
      const tokens = [
        open('('),
        lit(1),
        op('add', 3),
        lit(2),
        close(')'),
        op('mul', 2),
        lit(3)
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [1, 2, 'add', 3, 'mul']);
    });

    it('должен позволять любой закрывающей скобке закрывать любую открывающую', function () {
      // [1 + 2) -> 1 2 +
      const tokens = [
        open('['),
        lit(1),
        op('add', 3),
        lit(2),
        close(')')
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [1, 2, 'add']);
    });

    it('должен поддерживать пустые скобки вне вызова функции', function () {
      // () -> []
      const tokens = [open('('), close(')')];
      assert.deepStrictEqual(shuntingYard(tokens), []);
    });

    it('должен выбрасывать ошибку "Unpaired brackets" при лишней закрывающей скобке', function () {
      const tokens = [lit(1), op('add', 3), lit(2), close(')')];
      assert.throws(() => shuntingYard(tokens), {
        name: 'Error',
        message: 'Unpaired brackets'
      });
    });
  });

  describe('Функции (явные, вариативные и динамические через variable)', function () {
    it('должен сразу отправлять в выход функцию с arity === 0', function () {
      // rand + 1 -> rand/0 1 add
      const tokens = [fn('rand', 0), op('add', 3), lit(1)];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), ['rand/0', 1, 'add']);
    });

    it('должен корректно обрабатывать функцию с 1 аргументом: sin(x)', function () {
      const tokens = [fn('sin', 1), open('('), vari('x'), close(')')];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), ['x', 'sin/1']);
    });

    it('должен корректно обрабатывать функцию с несколькими аргументами: max(1, 2 + 3)', function () {
      const tokens = [
        fn('max', 2),
        open('('),
        lit(1),
        comma(),
        lit(2),
        op('add', 3),
        lit(3),
        close(')')
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [1, 2, 3, 'add', 'max/2']);
    });

    it('должен поддерживать функции с переменным числом аргументов (arity: -1)', function () {
      // sum() -> sum/0
      const call0 = [fn('sum', -1), open('('), close(')')];
      assert.deepStrictEqual(formatPoliz(shuntingYard(call0)), ['sum/0']);

      // sum(10) -> 10 sum/1
      const call1 = [fn('sum', -1), open('('), lit(10), close(')')];
      assert.deepStrictEqual(formatPoliz(shuntingYard(call1)), [10, 'sum/1']);

      // sum(1, 2, 3, 4) -> 1 2 3 4 sum/4
      const call4 = [
        fn('sum', -1),
        open('('),
        lit(1),
        comma(),
        lit(2),
        comma(),
        lit(3),
        comma(),
        lit(4),
        close(')')
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(call4)), [1, 2, 3, 4, 'sum/4']);
    });

    it('должен корректно обрабатывать вложенные вариативные функции (arity: -1)', function () {
      // sum(1, avg(2, 3, 4), 5) -> 1 2 3 4 avg/3 5 sum/3
      const tokens = [
        fn('sum', -1),
        open('('),
        lit(1),
        comma(),
        fn('avg', -1),
        open('('),
        lit(2),
        comma(),
        lit(3),
        comma(),
        lit(4),
        close(')'),
        comma(),
        lit(5),
        close(')')
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [1, 2, 3, 4, 'avg/3', 5, 'sum/3']);
    });

    it('должен выбрасывать ошибку при несовпадении арности у известной функции', function () {
      // max имеет arity: 2, но передан 1 аргумент: max(1)
      const tokens = [fn('max', 2), open('('), lit(1), close(')')];
      assert.throws(() => shuntingYard(tokens), {
        name: 'Error',
        message: 'Incorrect arity of function max'
      });
    });

    it('должен распознавать вызов неизвестной функции (variable + open) и вычислять её арность', function () {
      // foo() -> foo/0
      const call0 = [vari('foo'), open('('), close(')')];
      assert.deepStrictEqual(formatPoliz(shuntingYard(call0)), ['foo/0']);

      // bar(10, 20, 30) -> 10 20 30 bar/3
      const call3 = [
        vari('bar'),
        open('('),
        lit(10),
        comma(),
        lit(20),
        comma(),
        lit(30),
        close(')')
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(call3)), [10, 20, 30, 'bar/3']);
    });

    it('должен корректно обрабатывать вложенные вызовы функций: max(1, foo(2, 3))', function () {
      const tokens = [
        fn('max', 2),
        open('('),
        lit(1),
        comma(),
        vari('foo'),
        open('('),
        lit(2),
        comma(),
        lit(3),
        close(')'),
        close(')')
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [1, 2, 3, 'foo/2', 'max/2']);
    });

    it('должен корректно сбрасывать arity до 1 для цепочки функций без скобок (sin(max(1, 2)) или sin cos(x))', function () {
      // В while(stack.top().token === "function") первая функция получает arity скобок, а внешняя — arity = 1
      // Пример: sin(max(1, 2)) -> max получает arity=2, sin получает arity=1
      const tokens = [
        fn('sin', 1),
        open('('),
        fn('max', 2),
        open('('),
        lit(1),
        comma(),
        lit(2),
        close(')'),
        close(')')
      ];
      assert.deepStrictEqual(formatPoliz(shuntingYard(tokens)), [1, 2, 'max/2', 'sin/1']);
    });
  });

  describe('Граничные случаи (текущее поведение алгоритма)', function () {
    it('выталкивает незакрытую открывающую скобку в output в конце разбора (не выбрасывает ошибку)', function () {
      // (1 + 2 -> 1 2 + open
      const tokens = [open('('), lit(1), op('add', 3), lit(2)];
      const res = shuntingYard(tokens);
      assert.deepStrictEqual(formatPoliz(res), [1, 2, 'add', 'open']);
    });

    it('не выбрасывает ошибку при запятой вне скобок', function () {
      // 1, 2 -> 1 2
      const tokens = [lit(1), comma(), lit(2)];
      const res = shuntingYard(tokens);
      assert.deepStrictEqual(formatPoliz(res), [1, 2]);
    });
  });
});
