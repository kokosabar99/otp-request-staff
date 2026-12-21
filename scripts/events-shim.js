// Polyfill untuk dynamic require('events') yang dipakai pg (CommonJS)
import {createRequire as __createRequire} from 'node:module';
const require = __createRequire('file:///');
