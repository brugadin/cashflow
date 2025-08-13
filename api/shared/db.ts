import path from 'path'
import { Database } from '../../server/lib/db'

// Singleton style DB instance for Functions (file-based)
let _db: Database | null = null
export function getDb(){
  if(!_db){
    const file = path.resolve(process.cwd(), 'data.sqlite')
    _db = new Database(file)
  }
  return _db
}
