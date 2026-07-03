import { NextRequest, NextResponse } from 'next/server'
import fs from 'fs'
import path from 'path'
import crypto from 'crypto'

const USERS_FILE = path.resolve(process.cwd(), '../vector_demo/users.json')

function hashPassword(password: string) {
  return crypto.createHash('sha256').update(password).digest('hex')
}

function readUsers() {
  if (!fs.existsSync(USERS_FILE)) return { users: [] }
  return JSON.parse(fs.readFileSync(USERS_FILE, 'utf-8'))
}

export async function POST(req: NextRequest) {
  const { email, password, name, role } = await req.json()

  if (!email || !password || !name || !role) {
    return NextResponse.json({ error: 'Заполните все поля' }, { status: 400 })
  }

  const db = readUsers()

  if (db.users.find((u: { email: string }) => u.email === email.toLowerCase())) {
    return NextResponse.json({ error: 'Email уже зарегистрирован' }, { status: 400 })
  }

  const user = {
    id: crypto.randomUUID(),
    email: email.toLowerCase().trim(),
    password_hash: hashPassword(password),
    name: name.trim(),
    role,
    telegram_id: null,
    restaurant_name: '',
    created_at: new Date().toISOString(),
  }

  db.users.push(user)
  fs.writeFileSync(USERS_FILE, JSON.stringify(db, null, 2))

  const safeUser = Object.fromEntries(
    Object.entries(user).filter(([key]) => key !== 'password_hash')
  )
  return NextResponse.json({ user: safeUser })
}
