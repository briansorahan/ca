import { Command } from 'commander'

const program = new Command()
  .name('ca')
  .description('Coding agent CLI')
  .version('0.1.0')

program
  .command('init')
  .description('Initialize .ca/, LanceDB, and update .gitignore')
  .action(async () => {
    const { init } = await import('./init.js')
    await init()
  })

const model = program.command('model').description('Manage local models')

model
  .command('list')
  .description('List available GGUF models on HuggingFace')
  .action(async () => {
    const { modelList } = await import('./model.js')
    await modelList()
  })

model
  .command('pull <name>')
  .description('Download a model')
  .action(async (name: string) => {
    const { modelPull } = await import('./model.js')
    await modelPull(name)
  })

program
  .command('index')
  .description('Re-index the current project')
  .option('--full', 'Force full re-index (ignores mtime cache)')
  .action(async (options: { full?: boolean }) => {
    const { index } = await import('./index-cmd.js')
    await index({ full: options.full ?? false })
  })

const plan = program.command('plan').description('Manage plans')

plan
  .command('list')
  .description('List plans for the current project')
  .action(async () => {
    const { planList } = await import('./plan.js')
    await planList()
  })

plan
  .command('show <id>')
  .description('Show a specific plan')
  .action(async (id: string) => {
    const { planShow } = await import('./plan.js')
    await planShow(id)
  })

// Default action: start the REPL
program.action(async () => {
  const { startRepl } = await import('../repl/index.js')
  await startRepl()
})

program.parse()
