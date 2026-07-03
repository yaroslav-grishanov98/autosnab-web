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
  const { email, password } = await req.json()

  if (!email || !password) {
    return NextResponse.json({ error: 'Введите email и пароль' }, { status: 400 })
  }

  const db = readUsers()
  const user = db.users.find(
    (u: { email: string; password_hash: string }) =>
      u.email === email.toLowerCase().trim() && u.password_hash === hashPassword(password)
  )

  if (!user) {
    return NextResponse.json({ error: 'Неверный email или пароль' }, { status: 401 })
  }

  const safeUser = Object.fromEntries(
    Object.entries(user).filter(([key]) => key !== 'password_hash')
  )
  return NextResponse.json({ user: safeUser })
}
