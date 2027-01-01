import { mount } from 'svelte'
import '@fontsource-variable/space-grotesk'
import '@fontsource-variable/inter'
import './style.css'
import App from './App.svelte'

const target = document.getElementById('app')
if (!target) throw Error('Missing application root')
mount(App, { target })
