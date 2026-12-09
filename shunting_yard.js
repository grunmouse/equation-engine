/**
 * Алгоритм сортировочной станции
 */
function shuntingYard(tokens){
	const stack = [{token:'bottom'}];
	const output = [];
	stack.top = function(){return this[this.length-1];};
	
	for (let i = 0; i < tokens.length; i++){
		let token = tokens[i];
		
		if(token.token === "literal"){
			output.push(token);
		}
		else if(token.token==="variable"){
			const isCall = (i + 1 < tokens.length && tokens[i + 1].token === "open");
			if(isCall){
				stack.push({
					token:"function",
					name: token.name,
					arity:-1
				});
			}
			else{
				output.push(token);
			}
		}
		else if(token.token === "function"){
			if(token.arity === 0){
				output.push(token);
			}
			else{
				stack.push(token);
			}
		}
		else if(token.token === "operator"){
			while(stack.top().token === "operator"){
				let top = stack.top();
				if(top.order < token.order){
					output.push(stack.pop());
				}
				else if(top.order === token.order){
					if(top.right){
						break;
					}
					else{
						output.push(stack.pop());
					}
				}
				else{
					break;
				}
			}
			if(token.fix === 'postfix'){
				output.push(token);
			}
			else{
				stack.push(token);
			}
		}
		else if(token.token === "open"){
			const isEmptyCall = (i + 1 < tokens.length && tokens[i + 1].token === "close");
			token.arity = isEmptyCall ? 0 : 1;
			stack.push(token);
		}
		else if(token.token === "close"){
			while(["bottom", "open"].indexOf(stack.top().token)==-1){
				output.push(stack.pop());
			}
			if(stack.top().token !== "open"){
				throw new Error("Unpaired brackets");
			}
			let arity = stack.top().arity;
			stack.pop();
			while(stack.top().token === "function"){
				let func = stack.pop();
				if(func.arity == -1){
					func.arity = arity;
				}
				if(func.arity != arity){
					throw new Error('Incorrect arity of function '+ func.name);
				}
				output.push(func);
				arity = 1;
			}
		}
		else if(token.token === "colon"){
			while(["bottom", "open"].indexOf(stack.top().token)==-1){
				output.push(stack.pop());
			}
			stack.top().arity++;
		}
	}
	
	while(stack.top().token !== "bottom"){
		output.push(stack.pop());
	}
	
	return output;
}

module.exports = shuntingYard;