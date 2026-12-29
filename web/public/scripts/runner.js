// Small in-browser interpreter for the Python subset used by this repo's
// solutions. The Python source is compiled to a compact AST at build time; this
// file evaluates that AST against the day's embedded input and reports timing.

const BREAK = Symbol('break');

class ReturnSignal {
  constructor(value) {
    this.value = value;
  }
}

class PyError extends Error {}

class Env {
  constructor(parent = null) {
    this.vars = Object.create(null);
    this.parent = parent;
  }
  get(name) {
    let scope = this;
    while (scope) {
      if (name in scope.vars) return scope.vars[name];
      scope = scope.parent;
    }
    throw new PyError(`NameError: ${name} is not defined`);
  }
  set(name, value) {
    this.vars[name] = value;
  }
}

function isTruthy(value) {
  if (value === null || value === undefined || value === false || value === 0 || value === '') return false;
  if (Array.isArray(value)) return value.length > 0;
  if (value instanceof Map || value instanceof Set) return value.size > 0;
  return true;
}

function keyOf(value) {
  if (Array.isArray(value)) return `[${value.map(keyOf).join(',')}]`;
  if (value instanceof Set) return `{${[...value].map(keyOf).join(',')}}`;
  if (typeof value === 'string') return `s:${value}`;
  if (typeof value === 'number') return `n:${value}`;
  if (value === null) return 'none';
  if (value === true) return 'true';
  if (value === false) return 'false';
  return `o:${String(value)}`;
}

const arrayCache = new WeakMap();
const arrayVersions = new WeakMap();

function touchArray(array) {
  arrayVersions.set(array, (arrayVersions.get(array) || 0) + 1);
}

function arrayMember(array, item) {
  if (array.length < 16) {
    for (let i = 0; i < array.length; i += 1) {
      if (sameValue(array[i], item)) return true;
    }
    return false;
  }
  const version = arrayVersions.get(array) || 0;
  let meta = arrayCache.get(array);
  if (!meta || meta.version !== version) {
    const set = new Set();
    for (let i = 0; i < array.length; i += 1) set.add(keyOf(array[i]));
    meta = { version, set };
    arrayCache.set(array, meta);
  }
  return meta.set.has(keyOf(item));
}

function sameValue(a, b) {
  if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i += 1) {
      if (!sameValue(a[i], b[i])) return false;
    }
    return true;
  }
  return false;
}

function member(container, item) {
  if (typeof container === 'string') return container.includes(item);
  if (Array.isArray(container)) return arrayMember(container, item);
  if (container instanceof Set) return container.has(item);
  if (container instanceof Map) return container.has(item);
  throw new PyError(`TypeError: unsupported membership test on ${typeof container}`);
}

function iterate(value) {
  if (Array.isArray(value)) return value;
  if (typeof value === 'string') return [...value];
  if (value instanceof Set) return [...value];
  if (value instanceof Map) return [...value.keys()];
  throw new PyError(`TypeError: ${typeof value} is not iterable`);
}

function sliceSpec(lower, upper, step) {
  return { __slice: true, lower, upper, step };
}

function sliceString(value, spec) {
  const len = value.length;
  const step = spec.step === null || spec.step === undefined ? 1 : Number(spec.step);
  if (step === 0) throw new PyError('ValueError: slice step cannot be zero');
  let start;
  let stop;
  if (step > 0) {
    start =
      spec.lower === null || spec.lower === undefined
        ? 0
        : spec.lower < 0
          ? Math.max(len + spec.lower, 0)
          : Math.min(spec.lower, len);
    stop =
      spec.upper === null || spec.upper === undefined
        ? len
        : spec.upper < 0
          ? Math.max(len + spec.upper, 0)
          : Math.min(spec.upper, len);
    if (step === 1) return value.slice(start, stop);
    let out = '';
    for (let i = start; i < stop; i += step) out += value[i];
    return out;
  }
  start =
    spec.lower === null || spec.lower === undefined
      ? len - 1
      : spec.lower < 0
        ? len + spec.lower
        : Math.min(spec.lower, len - 1);
  stop =
    spec.upper === null || spec.upper === undefined
      ? -1
      : spec.upper < 0
        ? len + spec.upper
        : Math.min(spec.upper, len - 1);
  let out = '';
  for (let i = start; i > stop; i += step) {
    if (i >= 0 && i < len) out += value[i];
  }
  return out;
}

function sliceArray(value, spec) {
  const len = value.length;
  const step = spec.step === null || spec.step === undefined ? 1 : Number(spec.step);
  if (step === 0) throw new PyError('ValueError: slice step cannot be zero');
  const out = [];
  let start;
  let stop;
  if (step > 0) {
    start =
      spec.lower === null || spec.lower === undefined
        ? 0
        : spec.lower < 0
          ? Math.max(len + spec.lower, 0)
          : Math.min(spec.lower, len);
    stop =
      spec.upper === null || spec.upper === undefined
        ? len
        : spec.upper < 0
          ? Math.max(len + spec.upper, 0)
          : Math.min(spec.upper, len);
    for (let i = start; i < stop; i += step) out.push(value[i]);
    return out;
  }
  start =
    spec.lower === null || spec.lower === undefined
      ? len - 1
      : spec.lower < 0
        ? len + spec.lower
        : Math.min(spec.lower, len - 1);
  stop =
    spec.upper === null || spec.upper === undefined
      ? -1
      : spec.upper < 0
        ? len + spec.upper
        : Math.min(spec.upper, len - 1);
  for (let i = start; i > stop; i += step) {
    if (i >= 0 && i < len) out.push(value[i]);
  }
  return out;
}

function getItem(object, key) {
  if (key && key.__slice) {
    if (typeof object === 'string') return sliceString(object, key);
    if (Array.isArray(object)) return sliceArray(object, key);
    throw new PyError('TypeError: slicing is only supported on strings and lists');
  }
  if (typeof object === 'string') {
    let index = key < 0 ? object.length + key : key;
    if (index < 0 || index >= object.length) throw new PyError('IndexError: string index out of range');
    return object[index];
  }
  if (Array.isArray(object)) {
    let index = key < 0 ? object.length + key : key;
    if (index < 0 || index >= object.length) throw new PyError('IndexError: list index out of range');
    return object[index];
  }
  if (object instanceof Map) {
    if (!object.has(key)) throw new PyError(`KeyError: ${String(key)}`);
    return object.get(key);
  }
  throw new PyError('TypeError: object is not subscriptable');
}

function setItem(object, key, value) {
  if (Array.isArray(object)) {
    let index = key < 0 ? object.length + key : key;
    if (index < 0 || index >= object.length) throw new PyError('IndexError: list assignment out of range');
    object[index] = value;
    touchArray(object);
    return;
  }
  if (object instanceof Map) {
    object.set(key, value);
    return;
  }
  throw new PyError('TypeError: object does not support item assignment');
}

function deleteItem(object, key) {
  if (object instanceof Map) {
    object.delete(key);
    return;
  }
  if (Array.isArray(object)) {
    const index = key < 0 ? object.length + key : key;
    if (index >= 0 && index < object.length) {
      object.splice(index, 1);
      touchArray(object);
    }
    return;
  }
  throw new PyError('TypeError: object does not support item deletion');
}

/* ---------- Z3-style linear real constraints (Day 7 Part 2) ---------- */

class LinExpr {
  constructor(terms, constant) {
    this.terms = terms;
    this.constant = constant;
  }
}

function exprFrom(value) {
  if (value instanceof LinExpr) return value;
  if (typeof value === 'number') return new LinExpr(new Map(), value);
  throw new PyError('TypeError: expected a number or linear expression');
}

function linAdd(a, b) {
  const left = exprFrom(a);
  const right = exprFrom(b);
  const terms = new Map(left.terms);
  for (const [name, coeff] of right.terms) terms.set(name, (terms.get(name) || 0) + coeff);
  return new LinExpr(terms, left.constant + right.constant);
}

function linScale(value, factor) {
  const expr = exprFrom(value);
  const terms = new Map();
  for (const [name, coeff] of expr.terms) terms.set(name, coeff * factor);
  return new LinExpr(terms, expr.constant * factor);
}

function linSub(a, b) {
  return linAdd(a, linScale(b, -1));
}

class Constraint {
  constructor(left, right) {
    this.left = left;
    this.right = right;
  }
}

function solveLinear(constraints) {
  const rows = [];
  for (const constraint of constraints) {
    if (!(constraint instanceof Constraint)) continue;
    const left = exprFrom(constraint.left);
    const right = exprFrom(constraint.right);
    const row = new Map();
    for (const [name, coeff] of left.terms) row.set(name, (row.get(name) || 0) + coeff);
    for (const [name, coeff] of right.terms) row.set(name, (row.get(name) || 0) - coeff);
    for (const [name, coeff] of [...row]) if (Math.abs(coeff) < 1e-12) row.delete(name);
    const constant = left.constant - right.constant;
    if (Math.abs(constant) > 1e-12) row.set('#', constant);
    if (row.size === 0) continue;
    rows.push(row);
  }
  const rlist = rows.map((row) => new Map(row));
  const remaining = new Set(rlist.map((_, index) => index));
  const pivots = new Map();
  const order = [];
  while (remaining.size > 0) {
    let best = -1;
    let bestLen = Infinity;
    for (const index of remaining) {
      const row = rlist[index];
      const vars = row.size - (row.has('#') ? 1 : 0);
      if (vars > 0 && vars < bestLen) {
        best = index;
        bestLen = vars;
        if (vars === 1) break;
      }
    }
    if (best < 0) break;
    remaining.delete(best);
    const row = rlist[best];
    let pivotVar = null;
    for (const name of row.keys()) {
      if (name !== '#') {
        pivotVar = name;
        break;
      }
    }
    if (!pivotVar) continue;
    const coeff = row.get(pivotVar);
    for (const [name, value] of row) row.set(name, value / coeff);
    pivots.set(pivotVar, row);
    order.push(pivotVar);
    const affected = [];
    for (const index of remaining) if (rlist[index].has(pivotVar)) affected.push(index);
    for (const index of affected) {
      const other = rlist[index];
      const scale = other.get(pivotVar);
      for (const [name, value] of row) {
        const next = (other.get(name) || 0) - scale * value;
        if (Math.abs(next) < 1e-10) other.delete(name);
        else other.set(name, next);
      }
      const vars = other.size - (other.has('#') ? 1 : 0);
      if (vars === 0) {
        if (other.has('#') && Math.abs(other.get('#')) > 1e-6) {
          throw new PyError('z3: constraints are unsatisfiable');
        }
        remaining.delete(index);
      }
    }
  }
  const values = new Map();
  for (let index = order.length - 1; index >= 0; index -= 1) {
    const name = order[index];
    const row = pivots.get(name);
    let constant = -(row.get('#') || 0);
    const free = new Map();
    for (const [key, coeff] of row) {
      if (key === name || key === '#') continue;
      const known = values.get(key);
      if (known) {
        constant -= coeff * known.constant;
        for (const [freeName, freeCoeff] of known.free) {
          free.set(freeName, (free.get(freeName) || 0) - coeff * freeCoeff);
        }
      } else {
        free.set(key, (free.get(key) || 0) - coeff);
      }
    }
    for (const [key, coeff] of [...free]) if (Math.abs(coeff) < 1e-10) free.delete(key);
    values.set(name, { constant, free });
  }
  return { values };
}

function evalLin(expr, solved) {
  const linear = exprFrom(expr);
  let value = linear.constant;
  for (const [name, coeff] of linear.terms) {
    const known = solved.get(name);
    if (!known) continue;
    let variable = known.constant;
    // Under-determined free variables only ever contribute 0 in this repo's solver.
    value += coeff * variable;
  }
  return value;
}

class SolverValue {
  constructor() {
    this.constraints = [];
    this.solution = null;
  }
  add(...items) {
    for (const item of items) {
      if (item instanceof Constraint) this.constraints.push(item);
    }
    return null;
  }
  check() {
    try {
      this.solution = solveLinear(this.constraints).values;
      return 'sat';
    } catch {
      this.solution = null;
      return 'unsat';
    }
  }
  model() {
    if (!this.solution) this.check();
    return new ModelValue(this.solution || new Map());
  }
}

class ModelValue {
  constructor(solution) {
    this.solution = solution;
  }
  eval(expr) {
    return new ModelExpr(evalLin(expr, this.solution));
  }
}

class ModelExpr {
  constructor(value) {
    this.value = value;
  }
  as_long() {
    return Math.round(this.value);
  }
}

class PathValue {
  constructor(path, inputText) {
    this.path = path;
    this.inputText = inputText;
  }
  with_name(name) {
    return new PathValue(name, this.inputText);
  }
  read_text() {
    return this.inputText;
  }
}

/* ---------- Operations ---------- */

function compareValues(op, a, b) {
  if (op === 'Eq') return sameValue(a, b);
  if (op === 'NotEq') return !sameValue(a, b);
  if (op === 'Lt') return a < b;
  if (op === 'Gt') return a > b;
  if (op === 'LtE') return a <= b;
  if (op === 'GtE') return a >= b;
  if (op === 'In') return member(b, a);
  if (op === 'NotIn') return !member(b, a);
  throw new PyError(`Unsupported comparison ${op}`);
}

function binaryOp(op, a, b) {
  if (a instanceof LinExpr || b instanceof LinExpr) {
    if (op === 'Add') return linAdd(a, b);
    if (op === 'Sub') return linSub(a, b);
    if (op === 'Mult') {
      if (typeof a === 'number') return linScale(b, a);
      if (typeof b === 'number') return linScale(a, b);
    }
    if (op === 'Div') {
      if (typeof b === 'number') return linScale(a, 1 / b);
    }
    if (op === 'FloorDiv') {
      if (typeof b === 'number') return linScale(a, 1 / b);
    }
  }
  switch (op) {
    case 'Add':
      if (Array.isArray(a) && Array.isArray(b)) return a.concat(b);
      return a + b;
    case 'Sub':
      return a - b;
    case 'Mult':
      if (Array.isArray(a)) {
        const out = [];
        for (let i = 0; i < b; i += 1) out.push(...a);
        return out;
      }
      if (typeof a === 'string') return a.repeat(b);
      return a * b;
    case 'Div':
      return a / b;
    case 'FloorDiv':
      return Math.floor(a / b);
    case 'Mod':
      return ((a % b) + b) % b;
    default:
      throw new PyError(`Unsupported operator ${op}`);
  }
}

function pyStr(value) {
  if (value === null || value === undefined) return 'None';
  if (value === true) return 'True';
  if (value === false) return 'False';
  if (typeof value === 'string') return value;
  if (typeof value === 'number') return String(value);
  if (Array.isArray(value)) return `[${value.map((item) => pyRepr(item)).join(', ')}]`;
  if (value instanceof Set) return `{${[...value].map((item) => pyRepr(item)).join(', ')}}`;
  if (value instanceof Map) {
    return `{${[...value.entries()].map(([k, v]) => `${pyRepr(k)}: ${pyRepr(v)}`).join(', ')}}`;
  }
  return String(value);
}

function pyRepr(value) {
  return typeof value === 'string' ? `'${value}'` : pyStr(value);
}

function makeRuntime(inputText) {
  const runtime = { stdout: [] };

  const product = (args, kwargs) => {
    const pools = args.map((value) => iterate(value));
    const repeat = kwargs.repeat === undefined ? 1 : Number(kwargs.repeat);
    let out = [[]];
    for (let round = 0; round < repeat; round += 1) {
      const next = [];
      for (const prefix of out) {
        for (const pool of pools) {
          for (const item of pool) next.push([...prefix, item]);
        }
      }
      out = next;
    }
    return out;
  };

  const modules = {
    itertools: {
      __module: true,
      methods: { product },
    },
  };

  const builtins = {
    print: (args) => {
      runtime.stdout.push(args.map(pyStr).join(' '));
      return null;
    },
    int: (args) => {
      const value = args[0];
      if (typeof value === 'string') {
        const parsed = Number.parseInt(value, 10);
        if (Number.isNaN(parsed)) throw new PyError(`ValueError: invalid int ${value}`);
        return parsed;
      }
      return Math.trunc(Number(value));
    },
    str: (args) => pyStr(args[0] === undefined ? '' : args[0]),
    len: (args) => {
      const value = args[0];
      if (typeof value === 'string' || Array.isArray(value)) return value.length;
      if (value instanceof Map || value instanceof Set) return value.size;
      throw new PyError('TypeError: object has no len()');
    },
    range: (args) => {
      let start = 0;
      let stop;
      let step = 1;
      if (args.length === 1) stop = args[0];
      else {
        [start, stop] = args;
        if (args.length > 2) step = args[2];
      }
      const out = [];
      if (step > 0) for (let i = start; i < stop; i += step) out.push(i);
      else if (step < 0) for (let i = start; i > stop; i += step) out.push(i);
      return out;
    },
    list: (args) => [...iterate(args[0] === undefined ? [] : args[0])],
    tuple: (args) => [...iterate(args[0] === undefined ? [] : args[0])],
    set: (args) => new Set(iterate(args[0] === undefined ? [] : args[0])),
    dict: () => new Map(),
    sorted: (args, kwargs) => {
      const items = [...iterate(args[0])];
      const keyFn = kwargs.key;
      const keyed = items.map((item) => ({
        item,
        key: keyFn ? callValue(keyFn, [item], {}) : item,
      }));
      keyed.sort((a, b) => {
        if (a.key < b.key) return -1;
        if (a.key > b.key) return 1;
        return 0;
      });
      if (kwargs.reverse) keyed.reverse();
      return keyed.map((entry) => entry.item);
    },
    sum: (args) => {
      let total = 0;
      for (const item of iterate(args[0])) total += item;
      return total;
    },
    oct: (args) => `0o${Number(args[0]).toString(8)}`,
    map: (args) => [...iterate(args[1])].map((item) => callValue(args[0], [item], {})),
    Path: (args) => new PathValue(args[0], inputText),
    Real: (args) => new LinExpr(new Map([[args[0], 1]]), 0),
    Solver: () => new SolverValue(),
    sat: 'sat',
  };

  return { runtime, modules, builtins };
}

/* ---------- Evaluation ---------- */

let activeRuntime = null;

function callValue(fn, args, kwargs) {
  if (typeof fn === 'function') return fn(args, kwargs); // built-in wrapper
  if (fn && fn.__pyfunc) {
    const env = new Env(fn.closure);
    for (let index = 0; index < fn.params.length; index += 1) {
      env.set(fn.params[index], args[index] ?? null);
    }
    if (fn.expr) return evalExpr(fn.expr, env);
    try {
      execBlock(fn.body, env);
    } catch (signal) {
      if (signal instanceof ReturnSignal) return signal.value;
      throw signal;
    }
    return null;
  }
  throw new PyError('TypeError: object is not callable');
}

function callMethod(object, name, args, kwargs) {
  if (object && object.__module) {
    const method = object.methods[name];
    if (!method) throw new PyError(`AttributeError: module has no method ${name}`);
    return method(args, kwargs);
  }
  if (typeof object === 'string') {
    if (name === 'split') {
      const sep = args[0];
      if (sep === undefined) {
        const trimmed = object.trim();
        return trimmed === '' ? [] : trimmed.split(/\s+/);
      }
      return object.split(sep);
    }
    if (name === 'splitlines') {
      const out = object.split(/\r\n|\n|\r/);
      if (out.length && out[out.length - 1] === '') out.pop();
      return out;
    }
    if (name === 'replace') return object.split(args[0]).join(args[1]);
    if (name === 'join') return args[0].join(object);
    if (name === 'strip') return args[0] ? object.replace(new RegExp(`^[${args[0]}]+|[${args[0]}]+$`, 'g'), '') : object.trim();
    if (name === 'index') {
      const index = object.indexOf(args[0]);
      if (index < 0) throw new PyError('ValueError: substring not found');
      return index;
    }
  }
  if (Array.isArray(object)) {
    if (name === 'append') {
      object.push(args[0]);
      touchArray(object);
      return null;
    }
    if (name === 'index') {
      for (let index = 0; index < object.length; index += 1) {
        if (sameValue(object[index], args[0])) return index;
      }
      throw new PyError('ValueError: item not found');
    }
  }
  if (object instanceof Map) {
    if (name === 'items') return [...object.entries()];
    if (name === 'keys') return [...object.keys()];
    if (name === 'values') return [...object.values()];
    if (name === 'get') return object.has(args[0]) ? object.get(args[0]) : args[1] ?? null;
  }
  if (object instanceof Set) {
    if (name === 'add') {
      object.add(args[0]);
      return null;
    }
    if (name === 'update') {
      for (const item of iterate(args[0])) object.add(item);
      return null;
    }
    if (name === 'discard') {
      object.delete(args[0]);
      return null;
    }
  }
  if (object instanceof PathValue) {
    if (name === 'with_name') return object.with_name(args[0]);
    if (name === 'read_text') return object.read_text();
  }
  if (object instanceof SolverValue) {
    if (name === 'add') return object.add(...args);
    if (name === 'check') return object.check();
    if (name === 'model') return object.model();
  }
  if (object instanceof ModelValue) {
    if (name === 'eval') return object.eval(args[0]);
  }
  if (object instanceof ModelExpr) {
    if (name === 'as_long') return object.as_long();
  }
  throw new PyError(`AttributeError: object has no method ${name}`);
}

function assignTarget(target, value, env) {
  if (target.t === 'Name') {
    env.set(target.id, value);
    return;
  }
  if (target.t === 'Tuple' || target.t === 'List') {
    if (!Array.isArray(value)) throw new PyError('TypeError: cannot unpack non-iterable');
    for (let index = 0; index < target.elts.length; index += 1) {
      assignTarget(target.elts[index], value[index], env);
    }
    return;
  }
  if (target.t === 'Subscript') {
    const object = evalExpr(target.value, env);
    const key = evalExpr(target.slice, env);
    setItem(object, key, value);
    return;
  }
  throw new PyError(`Unsupported assignment target ${target.t}`);
}

function evalCall(node, env) {
  let receiver = null;
  let methodName = null;
  let fn = null;
  if (node.func.t === 'Attribute') {
    receiver = evalExpr(node.func.value, env);
    methodName = node.func.attr;
  } else {
    fn = evalExpr(node.func, env);
  }
  const args = [];
  if (node.args) for (const arg of node.args) args.push(evalExpr(arg, env));
  const kwargs = {};
  if (node.keywords) {
    for (const kw of node.keywords) kwargs[kw.arg] = evalExpr(kw.value, env);
  }
  if (receiver !== null) return callMethod(receiver, methodName, args, kwargs);
  return callValue(fn, args, kwargs);
}

function evalCompare(node, env) {
  let left = evalExpr(node.left, env);
  const ops = node.ops;
  const comparators = node.comparators;
  for (let index = 0; index < ops.length; index += 1) {
    const right = evalExpr(comparators[index], env);
    const op = ops[index].t;
    if (op === 'Eq' && (left instanceof LinExpr || right instanceof LinExpr)) {
      const constraint = new Constraint(left, right);
      if (ops.length === 1) return constraint;
      left = constraint;
      continue;
    }
    if (op === 'Eq' || op === 'NotEq') {
      const equal = sameValue(left, right);
      if (op === 'Eq' ? !equal : equal) return false;
    } else if (!compareValues(op, left, right)) {
      return false;
    }
    left = right;
  }
  return true;
}

function evalComprehension(node, env) {
  const generators = node.generators;
  if (generators.length === 1 && generators[0].target.t === 'Name' && (!generators[0].ifs || generators[0].ifs.length === 0)) {
    const gen = generators[0];
    const items = iterate(evalExpr(gen.iter, env));
    const child = new Env(env);
    const name = gen.target.id;
    const out = new Array(items.length);
    for (let index = 0; index < items.length; index += 1) {
      child.set(name, items[index]);
      out[index] = evalExpr(node.elt, child);
    }
    return out;
  }
  const out = [];
  const walk = (index, scope) => {
    if (index === generators.length) {
      out.push(evalExpr(node.elt, scope));
      return;
    }
    const gen = generators[index];
    const items = iterate(evalExpr(gen.iter, scope));
    for (const item of items) {
      const child = new Env(scope);
      assignTarget(gen.target, item, child);
      let ok = true;
      if (gen.ifs) {
        for (const condition of gen.ifs) {
          if (!isTruthy(evalExpr(condition, child))) {
            ok = false;
            break;
          }
        }
      }
      if (ok) walk(index + 1, child);
    }
  };
  walk(0, env);
  return out;
}

function evalExpr(node, env) {
  switch (node.t) {
    case 'Constant':
      return node.value;
    case 'Name':
      return env.get(node.id);
    case 'JoinedStr':
      return node.values.map((part) => evalExpr(part, env)).join('');
    case 'List':
      return node.elts ? node.elts.map((item) => evalExpr(item, env)) : [];
    case 'Tuple':
      return node.elts ? node.elts.map((item) => evalExpr(item, env)) : [];
    case 'Set':
      return new Set((node.elts || []).map((item) => evalExpr(item, env)));
    case 'Dict': {
      const map = new Map();
      for (let index = 0; index < (node.keys || []).length; index += 1) {
        map.set(evalExpr(node.keys[index], env), evalExpr(node.values[index], env));
      }
      return map;
    }
    case 'Slice':
      return sliceSpec(
        node.lower ? evalExpr(node.lower, env) : null,
        node.upper ? evalExpr(node.upper, env) : null,
        node.step ? evalExpr(node.step, env) : null,
      );
    case 'Subscript':
      return getItem(evalExpr(node.value, env), evalExpr(node.slice, env));
    case 'UnaryOp': {
      const value = evalExpr(node.operand, env);
      if (node.op.t === 'Not') return !isTruthy(value);
      if (node.op.t === 'USub') return -value;
      if (node.op.t === 'UAdd') return +value;
      throw new PyError(`Unsupported unary operator ${node.op.t}`);
    }
    case 'BinOp':
      return binaryOp(node.op.t, evalExpr(node.left, env), evalExpr(node.right, env));
    case 'BoolOp': {
      const op = node.op.t;
      let last = null;
      for (const valueNode of node.values) {
        last = evalExpr(valueNode, env);
        if (op === 'And') {
          if (!isTruthy(last)) return last;
        } else if (isTruthy(last)) {
          return last;
        }
      }
      return last;
    }
    case 'Compare':
      return evalCompare(node, env);
    case 'Call':
      return evalCall(node, env);
    case 'Lambda':
      return {
        __pyfunc: true,
        params: (node.args?.args || []).map((arg) => arg.arg),
        expr: node.body,
        closure: env,
      };
    case 'ListComp':
      return evalComprehension(node, env);
    case 'IfExp':
      return isTruthy(evalExpr(node.test, env)) ? evalExpr(node.body, env) : evalExpr(node.orelse, env);
    default:
      throw new PyError(`Unsupported expression ${node.t}`);
  }
}

function execBlock(statements, env) {
  for (const statement of statements || []) execStmt(statement, env);
}

function execStmt(node, env) {
  switch (node.t) {
    case 'Expr':
      evalExpr(node.value, env);
      return;
    case 'Assign': {
      const value = evalExpr(node.value, env);
      for (const target of node.targets) assignTarget(target, value, env);
      return;
    }
    case 'AugAssign': {
      const op = node.op.t;
      if (node.target.t === 'Name') {
        const value = binaryOp(op, env.get(node.target.id), evalExpr(node.value, env));
        env.set(node.target.id, value);
      } else if (node.target.t === 'Subscript') {
        const object = evalExpr(node.target.value, env);
        const key = evalExpr(node.target.slice, env);
        const value = binaryOp(op, getItem(object, key), evalExpr(node.value, env));
        setItem(object, key, value);
      } else {
        throw new PyError('Unsupported augmented assignment target');
      }
      return;
    }
    case 'If':
      if (isTruthy(evalExpr(node.test, env))) execBlock(node.body, env);
      else if (node.orelse) execBlock(node.orelse, env);
      return;
    case 'For': {
      const items = iterate(evalExpr(node.iter, env));
      for (let index = 0; index < items.length; index += 1) {
        assignTarget(node.target, items[index], env);
        try {
          execBlock(node.body, env);
        } catch (signal) {
          if (signal === BREAK) break;
          throw signal;
        }
      }
      if (node.orelse) execBlock(node.orelse, env);
      return;
    }
    case 'While': {
      while (isTruthy(evalExpr(node.test, env))) {
        try {
          execBlock(node.body, env);
        } catch (signal) {
          if (signal === BREAK) break;
          throw signal;
        }
      }
      if (node.orelse) execBlock(node.orelse, env);
      return;
    }
    case 'FunctionDef':
      env.set(node.name, {
        __pyfunc: true,
        params: (node.args?.args || []).map((arg) => arg.arg),
        body: node.body,
        closure: env,
      });
      return;
    case 'Return':
      throw new ReturnSignal(node.value ? evalExpr(node.value, env) : null);
    case 'Break':
      throw BREAK;
    case 'Delete':
      for (const target of node.targets) {
        if (target.t === 'Subscript') {
          deleteItem(evalExpr(target.value, env), evalExpr(target.slice, env));
        } else if (target.t === 'Name') {
          delete env.vars[target.id];
        } else {
          throw new PyError('Unsupported delete target');
        }
      }
      return;
    case 'Import':
      for (const alias of node.names) {
        const mod = activeRuntime.modules[alias.name];
        if (!mod) throw new PyError(`ModuleNotFoundError: ${alias.name}`);
        env.set(alias.asname || alias.name, mod);
      }
      return;
    case 'ImportFrom':
      if (node.module === 'pathlib') {
        if (node.names.some((alias) => alias.name === '*')) env.set('Path', activeRuntime.builtins.Path);
        else for (const alias of node.names) env.set(alias.asname || alias.name, activeRuntime.builtins.Path);
        return;
      }
      if (node.module === 'z3') {
        for (const alias of node.names) {
          if (alias.name === '*') {
            env.set('Real', activeRuntime.builtins.Real);
            env.set('Solver', activeRuntime.builtins.Solver);
            env.set('sat', activeRuntime.builtins.sat);
          } else {
            const value = activeRuntime.builtins[alias.name];
            if (value !== undefined) env.set(alias.asname || alias.name, value);
          }
        }
        return;
      }
      const mod = activeRuntime.modules[node.module];
      if (!mod) throw new PyError(`ModuleNotFoundError: ${node.module}`);
      for (const alias of node.names) {
        if (alias.name === '*') {
          for (const [name, method] of Object.entries(mod.methods)) env.set(name, method);
        } else if (mod.methods[alias.name]) {
          env.set(alias.asname || alias.name, mod.methods[alias.name]);
        }
      }
      return;
    case 'Pass':
      return;
    default:
      throw new PyError(`Unsupported statement ${node.t}`);
  }
}

export function runProgram(ast, inputText, filename = 'solution.py') {
  const runtimeBundle = makeRuntime(inputText);
  activeRuntime = runtimeBundle;
  const env = new Env();
  for (const [name, value] of Object.entries(runtimeBundle.builtins)) env.set(name, value);
  env.set('__name__', '__main__');
  env.set('__file__', filename);
  const started = performance.now();
  try {
    execBlock(ast.body, env);
  } finally {
    activeRuntime = null;
  }
  const elapsedMs = performance.now() - started;
  return { stdout: runtimeBundle.runtime.stdout.join('\n'), elapsedMs };
}

function formatMs(ms) {
  if (ms === null || ms === undefined) return '';
  if (ms >= 10000) return `${(ms / 1000).toFixed(1)} s`;
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  if (ms >= 100) return `${ms.toFixed(0)} ms`;
  return `${ms.toFixed(1)} ms`;
}

function initRunner() {
  const dataEl = document.getElementById('day-run-data');
  if (!dataEl) return;
  let data;
  try {
    data = JSON.parse(dataEl.textContent || '{}');
  } catch {
    return;
  }
  const scripts = data.scripts || {};
  const buttons = document.querySelectorAll('[data-run-script]');
  buttons.forEach((button) => {
    const filename = button.dataset.runScript;
    const entry = scripts[filename];
    if (!entry) return;
    const panel = button.closest('.code-panel');
    const controls = panel?.querySelector('[data-run-controls]');
    const output = panel?.querySelector('[data-run-output]');
    const stdout = panel?.querySelector('[data-run-stdout]');
    const time = panel?.querySelector('[data-run-time]');
    const status = panel?.querySelector('[data-run-status]');
    button.hidden = false;
    if (controls) controls.hidden = false;
    if (entry.slow) {
      button.title = 'This solution takes several seconds in the browser interpreter';
    }
    button.addEventListener('click', () => {
      if (!output || !stdout || !time || !status) return;
      const original = button.textContent;
      button.disabled = true;
      button.textContent = 'Running…';
      output.hidden = false;
      stdout.textContent = '';
      time.textContent = '';
      status.textContent = entry.slow
        ? 'Running in browser… this solution takes several seconds.'
        : 'Running in browser…';
      window.setTimeout(() => {
        try {
          const result = runProgram(entry.ast, data.input || '', filename);
          stdout.textContent = result.stdout || '(no output)';
          time.textContent = `Runtime ${formatMs(result.elapsedMs)}`;
          status.textContent = 'Run complete.';
        } catch (error) {
          stdout.textContent = `Error: ${error instanceof Error ? error.message : String(error)}`;
          time.textContent = '';
          status.textContent = 'Browser run failed.';
        } finally {
          button.disabled = false;
          button.textContent = original;
        }
      }, 30);
    });
  });
}

if (typeof document !== 'undefined') {
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initRunner);
  } else {
    initRunner();
  }
}
