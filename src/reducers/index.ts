import {Reducer, combineReducers} from 'redux';
import type {Action} from '../actions';
import {grid} from './grid';
import {screen} from './screen';
import {meta} from './meta';
import {wordlist} from './wordlist';
import {view} from './view';

export type CombinedState = {
  grid: ReturnType<typeof grid>;
  screen: ReturnType<typeof screen>;
  meta: ReturnType<typeof meta>;
  wordlist: ReturnType<typeof wordlist>;
  view: ReturnType<typeof view>;
};

export const crucibleApp = combineReducers({
  grid,
  screen,
  meta,
  wordlist,
  view,
// Redux 5 types reducers against `UnknownAction`, but ours are typed against
// the app's `Action` union, so pin the combined reducer's type explicitly.
}) as unknown as Reducer<CombinedState, Action>;
