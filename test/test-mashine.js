const assert = require('assert');
const createMashine = require('../mashine.js');

describe('createMashine', function () {
  const defaultCommands = {
    add: (a, b) => a + b,
    sub: (a, b) => a - b,
    neg: (a) => -a,
    mul: (a, b) => a * b,
    max: (a, b) => Math.max(a, b),
    constZero: () => 0,
    withEnv: (a, env) => a + (env ? env.offset : 0),
    boom: () => {
      throw new RangeError('boom!');
    }
  };

  const defaultGetVariable = (name, env) => {
    if (env && name in env) return env[name];
    return undefined;
  };

  const defaultValueParsers = {
    int: (val) => (typeof val === 'number' ? val : parseInt(val, 10)),
    hex: (str) => parseInt(str, 16),
    scaled: (val, env) => val * (env ? env.scale : 1)
  };

  let run;

  beforeEach(function () {
    run = createMashine(defaultCommands, defaultGetVariable, defaultValueParsers);
  });

  describe('Токены literal', function () {
    it('должен класть в стек готовое value, если для типа нет парсера', function () {
      const stack = run([{ token: 'literal', value: 42, type: 'raw' }]);
      assert.deepStrictEqual(stack, [42]);
    });

    it('должен вызывать valueParser с item.str, если item.value === undefined', function () {
      const stack = run([{ token: 'literal', str: 'ff', type: 'hex' }]);
      assert.deepStrictEqual(stack, [255]);
    });

    it('должен вызывать valueParser с item.value, если item.value определен', function () {
      const stack = run([{ token: 'literal', str: '10', value: 10, type: 'scaled' }], { scale: 5 });
      assert.deepStrictEqual(stack, [50]);
    });

    it('должен передавать (valOrStr, env, item) в valueParser', function () {
      let receivedArgs;
      const customRun = createMashine({}, () => {}, {
        custom: (...args) => {
          receivedArgs = args;
          return 'ok';
        }
      });
      const item = { token: 'literal', str: 'abc', type: 'custom' };
      const env = { user: 'test' };

      const stack = customRun([item], env);
      assert.deepStrictEqual(stack, ['ok']);
      assert.deepStrictEqual(receivedArgs, ['abc', env, item]);
    });
  });

  describe('Токены variable', function () {
    it('должен получать значение переменной через getVariable(name, env, item)', function () {
      let receivedArgs;
      const customRun = createMashine({}, (...args) => {
        receivedArgs = args;
        return 123;
      });
      const item = { token: 'variable', name: 'x' };
      const env = { x: 123 };

      const stack = customRun([item], env);
      assert.deepStrictEqual(stack, [123]);
      assert.deepStrictEqual(receivedArgs, ['x', env, item]);
    });
  });

  describe('Токены function', function () {
    it('должен вызывать функцию из commands с аргументами со стека и env', function () {
      const stack = run(
        [
          { token: 'literal', value: 10, type: 'raw' },
          { token: 'function', name: 'withEnv', arity: 1 }
        ],
        { offset: 5 }
      );
      assert.deepStrictEqual(stack, [15]);
    });

    it('должен корректно вызывать функцию с arity: 0, не трогая стек', function () {
      const stack = run([
        { token: 'literal', value: 99, type: 'raw' },
        { token: 'function', name: 'constZero', arity: 0 }
      ]);
      assert.deepStrictEqual(stack, [99, 0]);
    });

    it('должен использовать getFunction, если функции нет в commands', function () {
      let receivedArgs;
      const getFunction = (name, env, item) => {
        receivedArgs = [name, env, item];
        return (a, b) => a + b + 100;
      };
      const customRun = createMashine({}, defaultGetVariable, {}, getFunction);
      const fnItem = { token: 'function', name: 'dynamicAdd', arity: 2 };
      const env = { flag: true };

      const stack = customRun(
        [
          { token: 'literal', value: 1, type: 'raw' },
          { token: 'literal', value: 2, type: 'raw' },
          fnItem
        ],
        env
      );

      assert.deepStrictEqual(stack, [103]);
      assert.deepStrictEqual(receivedArgs, ['dynamicAdd', env, fnItem]);
    });

    it('должен выбрасывать ошибку, если функция не найдена ни в commands, ни в getFunction', function () {
      assert.throws(
        () => run([{ token: 'function', name: 'unknownFn', arity: 0 }]),
        {
          name: 'Error',
          message: 'Unknown function "unknownFn"'
        }
      );
    });
  });

  describe('Токены operator', function () {
    it('должен вызывать оператор по полю item.com и соблюдать порядок аргументов (a - b)', function () {
      const stack = run([
        { token: 'literal', value: 10, type: 'raw' },
        { token: 'literal', value: 3, type: 'raw' },
        { token: 'operator', sign: '-', com: 'sub', arity: 2 }
      ]);
      assert.deepStrictEqual(stack, [7]);
    });

    it('должен поддерживать унарные операторы (arity: 1)', function () {
      const stack = run([
        { token: 'literal', value: 5, type: 'raw' },
        { token: 'operator', sign: '-', com: 'neg', arity: 1 }
      ]);
      assert.deepStrictEqual(stack, [-5]);
    });

    it('должен выбрасывать ошибку для неизвестного оператора', function () {
      assert.throws(
        () => run([
			{ token: 'literal', value: 5, type: 'raw' },
			{ token: 'operator', sign: '?', com: 'unknownOp', arity: 1 }
		]),
        {
          name: 'Error',
          message: 'Unknown operator "unknownOp"'
        }
      );
    });
  });

  describe('Обработка ошибок выполнения и неизвестных токенов', function () {
    it('должен оборачивать ошибку внутри функции, сохраняя originalError, args и stack', function () {
      assert.throws(
        () =>
          run([
            { token: 'literal', value: 42, type: 'raw' },
            { token: 'function', name: 'boom', arity: 1 }
          ]),
        (err) => {
          assert.strictEqual(err.message, 'Error in boom([42])');
          assert.ok(err.originalError instanceof RangeError);
          assert.strictEqual(err.originalError.message, 'boom!');
          assert.deepStrictEqual(err.args, [42]);
          assert.strictEqual(err.stack, err.originalError.stack);
          return true;
        }
      );
    });

    it('должен оборачивать ошибку внутри оператора, сохраняя originalError, args и stack', function () {
      assert.throws(
        () =>
          run([
            { token: 'literal', value: 1, type: 'raw' },
            { token: 'literal', value: 2, type: 'raw' },
            { token: 'operator', sign: '!', com: 'boom', arity: 2 }
          ]),
        (err) => {
          assert.strictEqual(err.message, 'Error in boom([1,2])');
          assert.ok(err.originalError instanceof RangeError);
          assert.deepStrictEqual(err.args, [1, 2]);
          return true;
        }
      );
    });

    it('должен выбрасывать ошибку при встрече неизвестного типа токена', function () {
      assert.throws(
        () => run([{ token: 'weird_token' }]),
        {
          name: 'Error',
          message: 'Unknown command type "weird_token"'
        }
      );
    });
  });

  describe('Защита от некорректного стека (нехватка операндов)', function () {
    it('должен выбрасывать ошибку при нехватке операндов в стеке для оператора (stack underflow)', function () {
      assert.throws(
        () =>
          run(
            [
              { token: 'literal', value: 5, type: 'raw' },
              { token: 'operator', sign: '+', com: 'add', arity: 2 }
            ],
            { someEnvVar: 100 }
          ),
        /stack|operand|arity|argument|underflow/i
      );
    });

    it('должен выбрасывать ошибку при пустом стеке для унарного оператора', function () {
      assert.throws(
        () =>
          run([
            { token: 'operator', sign: '-', com: 'neg', arity: 1 }
          ]),
        /stack|operand|arity|argument|underflow/i
      );
    });

    it('должен выбрасывать ошибку при нехватке аргументов в стеке для функции (и не подставлять env вместо аргумента)', function () {
      let calledWith = null;
      const spyRun = createMashine(
        {
          binaryFn: (...args) => {
            calledWith = args;
            return 0;
          }
        },
        defaultGetVariable
      );

      assert.throws(
        () =>
          spyRun(
            [
              { token: 'literal', value: 10, type: 'raw' },
              { token: 'function', name: 'binaryFn', arity: 2 }
            ],
            { secret: 42 }
          ),
        /stack|operand|arity|argument|underflow/i
      );

      assert.strictEqual(calledWith, null, 'Функция не должна вызываться при нехватке операндов на стеке');
    });
  });

  describe('Комплексные выражения (ПОЛИЗ)', function () {
    it('должен вычислять сложное выражение: max(x, 10) + -2 * 3', function () {
      // ПОЛИЗ: x 10 max 2 neg 3 * +
      const poliz = [
        { token: 'variable', name: 'x' },
        { token: 'literal', str: '10', type: 'int' },
        { token: 'function', name: 'max', arity: 2 },
        { token: 'literal', value: 2, type: 'int' },
        { token: 'operator', com: 'neg', arity: 1 },
        { token: 'literal', value: 3, type: 'int' },
        { token: 'operator', com: 'mul', arity: 2 },
        { token: 'operator', com: 'add', arity: 2 }
      ];

      const stack = run(poliz, { x: 4 });
      // max(4, 10) = 10; (-2) * 3 = -6; 10 + (-6) = 4
      assert.deepStrictEqual(stack, [4]);
    });

    it('должен возвращать пустой массив для пустого ПОЛИЗ', function () {
      assert.deepStrictEqual(run([]), []);
    });
  });
});
