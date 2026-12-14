
function escapeRegExp(string) {
	return string.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}


function ensureFunctions(functions){
	for(let [key, oper] of Object.entries(functions)){
		oper.name = key;
		oper.token = "function";
		if(!oper.arity){
			oper.arity = 1;
		}
	}
	return functions;
}

function ensureOperators(operators){
	for(let [key, oper] of Object.entries(operators)){
		if(!oper.sign){
			oper.sign = key;
		}
		if(!oper.com){
			oper.com = key;
		}
		oper.token = "operator";
		if(!oper.arity){
			if(['prefix', 'postfix'].includes(oper.fix)){
				oper.arity = 1;
			}
			else{
				oper.arity = 2;
			}
		}
		if(!oper.fix){
			oper.fix = ['', 'prefix', 'infix'][oper.arity];
		}
	}
	
	return operators;
}

function handleOperators(operators){
	
	let operCollision = {};
	for(let oper of Object.values(operators)){
		operCollision[oper.sign] = operCollision[oper.sign] || [];
		operCollision[oper.sign].push(oper);
	}

	const operHandle = {};
	for(let sign of Object.keys(operCollision)){
		let opers = operCollision[sign];
		let conf = {};
		for(let oper of opers){
			conf[oper.fix] = oper;
		}
		if(opers.length === 1){
			conf.type = 'simple';
			conf.oper = opers[0];
		}
		else if(opers.length === 2){
			if(conf.infix && conf.prefix){
				conf.type = 'pi';
			}
			else if(conf.infix && conf.postfix){
				conf.type = 'ip';
			}
			else if(conf.prefix && conf.postfix){
				conf.type = 'pp';
			}
		}
		else if(opers.length === 3){
			conf.type = 'pip';
		}
		
		operHandle[sign] = conf;
	}
	
	return operHandle;
}


function prepareLexer(operators, functions, values, names, custom ={}, addBracket=true){

	const valuesPattern = values.map(a=>(a[0].source)).join('|');

	const isName = new RegExp('^'+names.source+'$');

	const keysToPatterns = (keys)=>{
		let arr = [...keys];
		arr = arr.filter(f=>(!isName.test(f)));
		arr.sort((a,b)=>(b.length - a.length || -(a<b)+(a>b)));
		arr = arr.map(escapeRegExp);
		return arr;
	};
		
	operators = ensureOperators(operators);

	const operHandle = handleOperators(operators);
	

	functions = ensureFunctions(functions);
	
	if(addBracket){
		custom['('] = {token:'open', operand:false};
		custom[')'] = {token:'close', operand:true};
		custom[','] = {token:'colon', operand:false};
	}
	
	
	let operSigns = keysToPatterns(Object.keys(operHandle));
	let functionNames = keysToPatterns(Object.keys(functions));
	let customSign = keysToPatterns(Object.keys(custom));
	
	let signs = keysToPatterns(Object.keys(operHandle).concat(Object.keys(functions), Object.keys(custom)));

	const lexPattern = [valuesPattern, names, ...signs].map(a=>(a.source || a)).filter(a=>(!!a)).join('|');

	const config = {
		lexPattern, valuesPattern, isName, values, operHandle, functions, custom
	};

	return config;
}

function doCreateLexer({lexPattern, valuesPattern, isName, values, operHandle, functions, custom={}}, addingSpan=false){
	return function equationLexer(str, addSpan=addingSpan){
		
		if(str.trim().length === 0){
			return [];
		}
		
		const tailPattern = '(?:\\s*$|[^\\S\\r\\n]*(?:\\r\\n?|\\n\\r?))+|[^\\S\\r\\n]*';
		
		const fullTokenPattern = `(\\s*)(${lexPattern})(${tailPattern})`;
		
		//const reLex = new RegExp(lexPattern + '|\\s+', 'g');
		const reFullToken = new RegExp(fullTokenPattern, 'g');
		const isValue = new RegExp('^(?:'+ valuesPattern + ')$');
		
		let matches = [...str.matchAll(reFullToken)];
		
		if(!matches || matches.length===0){
			throw new TypeError(`Empty tokens`);
		}
		
		//matches = matches.filter(a=>(a[0].trim().length));
		
		let tokens = [];
		let operand = false;
		for(let i=0; i<matches.length; ++i){
			let token = matches[i][2];
			//let first = token[0];
			if(isValue.test(token)){
				//число
				let value, type;
				for(let [re, t, fun] of values){
					let found = re.exec(token);
					if(found && found[0] === token){
						type = t;
						value = fun && fun(token);
						break;
					}
				}
				if(value && value.token == 'variable'){
					tokens[i] = value;
				}
				else{
					tokens[i] = {token:'literal', str:token, value, type};
				}
				operand=true;
			}
			/*else if(token === "("){
				tokens[i] = {token:"open", sign:token};
				operand = false;
			}
			else if(token === ")"){
				tokens[i] = {token:"close", sign:token};
				operand = true;
			}
			else if(token === ','){
				tokens[i] = {token:"colon", sign:token};
				operand = false;
			}*/
			else if(token in custom){
				//console.log(custom.token);
				const { operand: isOperand, ...rest } = custom[token];
				tokens[i] = { ...rest, sign: token };
				operand = !!isOperand;
			}
			else if(token in operHandle){
				let handle = operHandle[token];
				if(handle.type === 'simple'){
					tokens[i] = {...handle.oper};
					operand = tokens[i].fix === 'postfix';
				}
				else{
					tokens[i] = {token:'operator', sign:token, fix:handle.type, config:handle}
				}
			}
			else if(token in functions){
				let func = functions[token];
				tokens[i] = {...func};
				operand = false;
			}
			else if(isName.test(token)){
				//имя
				tokens[i] = {token:"variable", name:token};
				operand = true;
			}
			else{
				throw new TypeError(`Unknown token ${token}`);
			}
				
			if(addSpan){
				let [str, rostrum, token, tail] = matches[i];
				let start = matches[i].index;
				let tokenStart = start+rostrum.length;
				let tailStart = tokenStart+token.length;
				let end = start+str.length;
				tokens[i].span = {
					start,
					end,
					rostr: {
						start,
						end:tokenStart
					},
					token: {
						start:tokenStart,
						end:tailStart
					},
					tail: {
						start: tailStart,
						end
					}
				}
				
			}
		}
		
		return tokens;
	}
}


function createLexer(operators, functions, values, names, custom, addBracket=true, addingSpan=false){
	const config = prepareLexer(operators, functions, values, names, custom, addBracket);
	return doCreateLexer(config, addingSpan);
}

createLexer.prepareLexer = prepareLexer;

module.exports = createLexer;