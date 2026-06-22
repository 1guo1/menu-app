const express = require('express');
const path = require('path');
const Database = require('better-sqlite3');
const OpenAI = require('openai');
const fs = require('fs');

const app = express();
const PORT = 3821;

// ---- LAN-only access ----
function isPrivateIP(ip) {
  const normalizedIP = ip.replace(/^::ffff:/, '');
  if (normalizedIP === '127.0.0.1' || normalizedIP === '::1' || normalizedIP === 'localhost') return true;
  if (/^10\./.test(normalizedIP)) return true;
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(normalizedIP)) return true;
  if (/^192\.168\./.test(normalizedIP)) return true;
  return false;
}

app.set('trust proxy', false);
app.use((req, res, next) => {
  const clientIP = req.ip || req.connection.remoteAddress;
  if (!isPrivateIP(clientIP)) {
    return res.status(403).json({ error: '仅允许局域网访问' });
  }
  next();
});

app.use(express.json({ limit: '10mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ---- Database ----
const dbDir = path.join(__dirname, 'data');
if (!fs.existsSync(dbDir)) fs.mkdirSync(dbDir, { recursive: true });
const db = new Database(path.join(dbDir, 'menu.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS templates (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    steps TEXT NOT NULL DEFAULT '[]',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
  );
  CREATE TABLE IF NOT EXISTS recipes (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    title TEXT NOT NULL,
    source_url TEXT DEFAULT '',
    source_text TEXT DEFAULT '',
    template_id INTEGER DEFAULT NULL,
    ingredients TEXT DEFAULT '[]',
    steps TEXT DEFAULT '[]',
    tips TEXT DEFAULT '',
    difficulty TEXT DEFAULT '',
    cook_time TEXT DEFAULT '',
    image_url TEXT DEFAULT '',
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (template_id) REFERENCES templates(id)
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
`);

const defaultTemplates = [
  { name: '标准菜谱模板', steps: JSON.stringify(['菜名','食材清单','调料清单','步骤1：备料','步骤2：起锅','步骤3：烹饪','步骤4：调味','步骤5：装盘']) },
  { name: '简易菜谱模板', steps: JSON.stringify(['菜名','食材','做法步骤','小贴士']) },
  { name: '详细菜谱模板', steps: JSON.stringify(['菜名','难度','烹饪时间','食材清单','调料清单','步骤1：准备工作','步骤2：预处理食材','步骤3：起锅热油','步骤4：主料下锅','步骤5：调味','步骤6：收汁出锅','步骤7：摆盘装饰','小贴士']) }
];

const templateCount = db.prepare('SELECT COUNT(*) as count FROM templates').get().count;
if (templateCount === 0) {
  const insert = db.prepare('INSERT INTO templates (name, steps) VALUES (?, ?)');
  defaultTemplates.forEach(t => insert.run(t.name, t.steps));
}

// ---- OpenAI ----
function getOpenAIClient() {
  const row = db.prepare("SELECT value FROM settings WHERE key = 'openai_api_key'").get();
  const baseUrlRow = db.prepare("SELECT value FROM settings WHERE key = 'openai_base_url'").get();
  const modelRow = db.prepare("SELECT value FROM settings WHERE key = 'openai_model'").get();
  if (!row || !row.value) return null;
  const config = { apiKey: row.value };
  if (baseUrlRow && baseUrlRow.value) config.baseURL = baseUrlRow.value;
  const client = new OpenAI(config);
  return { client, model: modelRow ? modelRow.value : 'gpt-4o-mini' };
}

// ---- API: Settings ----
app.get('/api/settings', (req, res) => {
  const keys = ['openai_api_key', 'openai_base_url', 'openai_model'];
  const result = {};
  keys.forEach(key => {
    const row = db.prepare("SELECT value FROM settings WHERE key = ?").get(key);
    result[key] = row ? row.value : '';
  });
  if (result.openai_api_key && result.openai_api_key.length > 8) {
    const k = result.openai_api_key;
    result.openai_api_key_display = k.substring(0, 4) + '****' + k.substring(k.length - 4);
  } else {
    result.openai_api_key_display = result.openai_api_key ? '已设置' : '';
  }
  res.json(result);
});

app.post('/api/settings', (req, res) => {
  const { openai_api_key, openai_base_url, openai_model } = req.body;
  const upsert = db.prepare("INSERT OR REPLACE INTO settings (key, value) VALUES (?, ?)");
  if (openai_api_key !== undefined) upsert.run('openai_api_key', openai_api_key);
  if (openai_base_url !== undefined) upsert.run('openai_base_url', openai_base_url);
  if (openai_model !== undefined) upsert.run('openai_model', openai_model);
  res.json({ success: true });
});

// ---- API: Templates ----
app.get('/api/templates', (req, res) => {
  const templates = db.prepare('SELECT * FROM templates ORDER BY updated_at DESC').all();
  templates.forEach(t => t.steps = JSON.parse(t.steps));
  res.json(templates);
});

app.post('/api/templates', (req, res) => {
  const { name, steps } = req.body;
  if (!name || !steps || !Array.isArray(steps)) return res.status(400).json({ error: '模板名称和步骤不能为空' });
  const result = db.prepare('INSERT INTO templates (name, steps) VALUES (?, ?)').run(name, JSON.stringify(steps));
  res.json({ id: result.lastInsertRowid, name, steps });
});

app.put('/api/templates/:id', (req, res) => {
  const { name, steps } = req.body;
  db.prepare('UPDATE templates SET name = ?, steps = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?')
    .run(name, JSON.stringify(steps), req.params.id);
  res.json({ success: true });
});

app.delete('/api/templates/:id', (req, res) => {
  db.prepare('DELETE FROM templates WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ---- API: Recipes ----
app.get('/api/recipes', (req, res) => {
  const recipes = db.prepare('SELECT * FROM recipes ORDER BY updated_at DESC').all();
  recipes.forEach(r => {
    r.ingredients = JSON.parse(r.ingredients);
    r.steps = JSON.parse(r.steps);
  });
  res.json(recipes);
});

app.get('/api/recipes/:id', (req, res) => {
  const recipe = db.prepare('SELECT * FROM recipes WHERE id = ?').get(req.params.id);
  if (!recipe) return res.status(404).json({ error: '菜谱不存在' });
  recipe.ingredients = JSON.parse(recipe.ingredients);
  recipe.steps = JSON.parse(recipe.steps);
  res.json(recipe);
});

app.post('/api/recipes', (req, res) => {
  const { title, source_url, source_text, template_id, ingredients, steps, tips, difficulty, cook_time, image_url } = req.body;
  if (!title) return res.status(400).json({ error: '菜谱名称不能为空' });
  const result = db.prepare(
    `INSERT INTO recipes (title, source_url, source_text, template_id, ingredients, steps, tips, difficulty, cook_time, image_url)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(title, source_url || '', source_text || '', template_id || null,
    JSON.stringify(ingredients || []), JSON.stringify(steps || []),
    tips || '', difficulty || '', cook_time || '', image_url || '');
  res.json({ id: result.lastInsertRowid });
});

app.put('/api/recipes/:id', (req, res) => {
  const { title, source_url, source_text, template_id, ingredients, steps, tips, difficulty, cook_time, image_url } = req.body;
  db.prepare(
    `UPDATE recipes SET title=?, source_url=?, source_text=?, template_id=?, ingredients=?, steps=?, tips=?, difficulty=?, cook_time=?, image_url=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`
  ).run(title, source_url || '', source_text || '', template_id || null,
    JSON.stringify(ingredients || []), JSON.stringify(steps || []),
    tips || '', difficulty || '', cook_time || '', image_url || '', req.params.id);
  res.json({ success: true });
});

app.delete('/api/recipes/:id', (req, res) => {
  db.prepare('DELETE FROM recipes WHERE id = ?').run(req.params.id);
  res.json({ success: true });
});

// ---- API: AI Parse ----
app.post('/api/parse', async (req, res) => {
  const { url, text, template_id } = req.body;
  if (!url && !text) return res.status(400).json({ error: '请提供链接或文本内容' });

  const aiConfig = getOpenAIClient();
  if (!aiConfig) return res.status(400).json({ error: '请先在设置中配置 AI API Key' });
  const { client, model } = aiConfig;

  try {
    let templateSteps = null;
    if (template_id) {
      const tpl = db.prepare('SELECT * FROM templates WHERE id = ?').get(template_id);
      if (tpl) templateSteps = JSON.parse(tpl.steps);
    }

    let pageContent = text || '';
    if (url) {
      try {
        const fetchResp = await fetch(url, {
          headers: { 'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 16_0 like Mac OS X) AppleWebKit/605.1.15' },
          signal: AbortSignal.timeout(10000)
        });
        if (fetchResp.ok) {
          pageContent = await fetchResp.text();
          pageContent = pageContent
            .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '')
            .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '')
            .replace(/<[^>]+>/g, ' ')
            .replace(/\s+/g, ' ')
            .trim()
            .substring(0, 5000);
        }
      } catch (fetchErr) {
        console.log('URL fetch failed:', fetchErr.message);
        if (!pageContent) return res.status(400).json({ error: '无法抓取链接内容，请直接粘贴文章文本' });
      }
    }

    if (!pageContent) return res.status(400).json({ error: '无法获取内容，请直接粘贴文章文本' });

    const templateInstruction = templateSteps
      ? `请按照以下模板步骤组织菜谱内容：${templateSteps.join(' → ')}。每个步骤都要有对应内容。`
      : '请按照：菜名、食材清单、调料清单、步骤（从备料到装盘）、小贴士 的格式组织。';

    const completion = await client.chat.completions.create({
      model,
      messages: [
        {
          role: 'system',
          content: `你是一个专业的菜谱分析助手。用户会给你从社交媒体（如小红书、抖音等）复制的美食文章链接或文本内容，你需要从中提取出结构化的菜谱信息。
${templateInstruction}
返回严格的JSON格式，不要有任何额外文字：
{
  "title": "菜名",
  "ingredients": ["食材1：用量", "食材2：用量"],
  "steps": [{"order": 1, "title": "步骤标题", "content": "详细描述"}, {"order": 2, "title": "步骤标题", "content": "详细描述"}],
  "tips": "小贴士内容",
  "difficulty": "难度(简单/中等/困难)",
  "cook_time": "烹饪时间"
}`
        },
        { role: 'user', content: pageContent }
      ],
      temperature: 0.3,
      response_format: { type: 'json_object' }
    });

    const parsed = JSON.parse(completion.choices[0].message.content);
    parsed.source_url = url || '';
    parsed.source_text = pageContent.substring(0, 500);
    parsed.template_id = template_id || null;
    res.json(parsed);
  } catch (err) {
    console.error('Parse error:', err);
    if (err.status === 401) {
      res.status(401).json({ error: 'API Key 无效，请检查设置' });
    } else {
      res.status(500).json({ error: 'AI 解析失败：' + (err.message || '未知错误') });
    }
  }
});

// SPA fallback
app.get('/{*splat}', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// ---- Start ----
const { networkInterfaces } = require('os');
const nets = networkInterfaces();
const lanIPs = [];
for (const name of Object.keys(nets)) {
  for (const net of nets[name]) {
    if (net.family === 'IPv4' && !net.internal) lanIPs.push(net.address);
  }
}

app.listen(PORT, '0.0.0.0', () => {
  console.log('=====================================');
  console.log('   菜谱管家 已启动');
  console.log('=====================================');
  console.log(`  本机访问: http://localhost:${PORT}`);
  lanIPs.forEach(ip => console.log(`  局域网访问: http://${ip}:${PORT}`));
  console.log('  (手机连接同一WiFi后用局域网地址访问)');
  console.log('=====================================');
});
