import {defineConfig} from "@playwright/test";
import base from './playwright.config';
export default defineConfig({...base,projects:[...base.projects!,{name:'tablet',use:{viewport:{width:820,height:1180}}}]});
