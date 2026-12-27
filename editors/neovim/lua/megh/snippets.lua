-- Megh's TypeScript snippets (megh-controller, megh-service, ...) as an LSP
-- completion source that runs inside Neovim: no process, no snippet plugin.
-- Template snippets come from the Megh language server.
local M = {}

local items

local function load()
  if items then return items end
  local here = debug.getinfo(1, 'S').source:sub(2)
  local file = vim.fn.fnamemodify(here, ':p:h:h:h') .. '/data/typescript-snippets.json'
  items = {}
  for name, s in pairs(vim.json.decode(table.concat(vim.fn.readfile(file), '\n'))) do
    local body = type(s.body) == 'table' and table.concat(s.body, '\n') or s.body
    table.insert(items, { prefix = s.prefix, body = body, detail = s.description or name })
  end
  table.sort(items, function(a, b) return a.prefix < b.prefix end)
  return items
end

--- Completion items for a word typed at the start of a line, else none.
local function complete(params)
  local bufnr = vim.uri_to_bufnr(params.textDocument.uri)
  local row, col = params.position.line, params.position.character
  local line = vim.api.nvim_buf_get_lines(bufnr, row, row + 1, false)[1] or ''
  -- Only ASCII can match, so bytes and the client's UTF-16 units are the same.
  local indent, typed = line:sub(1, col):match('^(%s*)([%w-]*)$')
  if not typed then return {} end
  local range = {
    start = { line = row, character = #indent },
    ['end'] = { line = row, character = col },
  }
  return vim.tbl_map(function(s)
    return {
      label = s.prefix,
      kind = 15, -- Snippet
      detail = s.detail,
      documentation = { kind = 'markdown', value = '```typescript\n' .. s.body:gsub('%${%d+:([^}]*)}', '%1'):gsub('%${?%d+}?', '') .. '\n```' },
      filterText = s.prefix,
      insertTextFormat = 2, -- Snippet
      insertTextMode = 2, -- adjustIndentation
      textEdit = { range = range, newText = s.body },
    }
  end, load())
end

--- An LSP server as Neovim's client expects one from a `cmd` function.
local function server(dispatchers)
  -- Answer later, like a real server: Neovim can't show the completion menu
  -- while it is still sending the request.
  local function reply(callback, result)
    vim.schedule(function() callback(nil, result) end)
  end
  local closing, id = false, 0
  local function stop()
    if closing then return end
    closing = true
    dispatchers.on_exit(0, 0)
  end
  return {
    request = function(method, params, callback)
      id = id + 1
      if method == 'initialize' then
        reply(callback, {
          capabilities = { completionProvider = { triggerCharacters = { '-' } } },
          serverInfo = { name = 'megh-snippets' },
        })
      elseif method == 'textDocument/completion' then
        reply(callback, complete(params))
      else
        reply(callback, nil)
      end
      return true, id
    end,
    notify = function(method)
      if method == 'exit' then stop() end
      return true
    end,
    is_closing = function() return closing end,
    terminate = stop,
  }
end

--- Make `<C-x><C-o>` expand a snippet it inserts, instead of leaving its label.
--- Neovim 0.11 and later; completion plugins do this themselves.
function M.expand_on_accept(client, bufnr)
  if vim.lsp.completion then vim.lsp.completion.enable(true, client.id, bufnr, { autotrigger = false }) end
end

--- Does a package.json at or above `file` depend on a Megh package?
local function megh_root(file)
  for _, found in ipairs(vim.fs.find('package.json', { path = vim.fs.dirname(file), upward = true, limit = math.huge })) do
    local ok, lines = pcall(vim.fn.readfile, found)
    if ok and table.concat(lines, '\n'):find('"@meghjs/', 1, true) then return vim.fs.dirname(found) end
  end
end

--- Offer the snippets in `bufnr` when it belongs to a Megh project.
function M.start(bufnr)
  local file = vim.api.nvim_buf_get_name(bufnr)
  if vim.bo[bufnr].buftype ~= '' or file == '' or file:match('^%a[%w+.-]+://') then return end
  local root = megh_root(file)
  if not root then return end
  vim.lsp.start({
    name = 'megh-snippets',
    cmd = server,
    root_dir = root,
    on_attach = M.expand_on_accept,
  }, { bufnr = bufnr })
end

return M
