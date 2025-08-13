import fs from 'fs'
import path from 'path'

type Row = { id: number; ts: string; [k: string]: any }
type Data = { telemetry: Row[]; suggestions: Row[]; config: Record<string, any> }

class FileDatabase {
  private file: string
  private data: Data
  private lastId: number
  constructor(file: string){
    this.file = file
    this.data = { telemetry: [], suggestions: [], config: {} }
    this.lastId = 0
    this.load()
  }
  private load(){
    try{
      if (fs.existsSync(this.file)){
        const raw = JSON.parse(fs.readFileSync(this.file, 'utf-8')) as Data
        this.data = raw || this.data
        const maxId = Math.max(0,
          ...this.data.telemetry.map(r=>r.id||0),
          ...this.data.suggestions.map(r=>r.id||0)
        )
        this.lastId = maxId
      } else {
        fs.mkdirSync(path.dirname(this.file), { recursive: true })
        this.save()
      }
    }catch{ this.save() }
  }
  private save(){ fs.writeFileSync(this.file, JSON.stringify(this.data, null, 2)) }
  private nextId(){ return ++this.lastId }
  insertTelemetry(event: string, payload: any){
    const row: Row = { id: this.nextId(), ts: new Date().toISOString(), event, payload: JSON.stringify(payload ?? null) }
    this.data.telemetry.push(row); this.save()
  }
  listTelemetry(limit=200){ return [...this.data.telemetry].sort((a,b)=> b.id-a.id).slice(0,limit) }
  insertSuggestion(kind: string, payload: any){
    const row: Row = { id: this.nextId(), ts: new Date().toISOString(), kind, payload: JSON.stringify(payload ?? null) }
    this.data.suggestions.push(row); this.save()
  }
  listSuggestions(limit=100){ return [...this.data.suggestions].sort((a,b)=> b.id-a.id).slice(0,limit) }
  getConfig<T=any>(key: string): T | null { return (this.data.config[key] ?? null) as T | null }
  setConfig(key: string, value: any){ this.data.config[key] = value; this.save() }
}

let _db: FileDatabase | null = null
export function getDb(){
  if(!_db){
    const file = path.resolve(process.cwd(), 'data.sqlite')
    _db = new FileDatabase(file)
  }
  return _db
}
