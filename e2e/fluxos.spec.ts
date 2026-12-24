import { readFile } from 'node:fs/promises';
import { devices, expect, test, type Browser, type Page } from '@playwright/test';

const report = { name: 'laudo.pdf', mimeType: 'application/pdf', buffer: Buffer.from('%PDF-1.7\nexemplo\n%%EOF\n') };
const pin = '482915';
/** O banco é o mesmo para todos: cada teste usa um tutor fictício só dele. */
const tutors = {
  journey: { phone: '(11) 95555-9001', cpf: '529.982.247-25' },
  reception: { phone: '(11) 95555-9002', cpf: '111.444.777-35' },
  erased: { phone: '(11) 95555-9003', cpf: '390.533.447-05' },
  direct: { phone: '(11) 95555-9005', cpf: '123.456.789-09' },
  unknown: { phone: '(11) 95555-9004' },
};

async function signIn(page: Page, login: string, password = 'demonstracao') {
  await page.goto('/');
  await page.getByLabel('Usuário ou e-mail').fill(login);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
}
async function registerExam(page: Page, { phone, cpf, pet, doctor }: { phone: string; cpf: string; pet: string; doctor?: string }) {
  await page.getByRole('button', { name: 'Registrar exame' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('WhatsApp do tutor').fill(phone);
  const unit = dialog.getByLabel('Unidade');
  if (await unit.count()) await unit.selectOption({ label: 'Unidade Centro' });
  await dialog.getByLabel('CPF do tutor').fill(cpf);
  await dialog.getByLabel('Nome do pet').fill(pet);
  await dialog.getByRole('button', { name: 'Radiografia' }).click();
  if (doctor) await dialog.getByRole('group', { name: 'Quem fez o exame' }).getByRole('button', { name: doctor }).click();
  await dialog.getByRole('button', { name: 'Registrar exame' }).click();
  await expect(page.getByText(`Exame registrado para ${pet}.`)).toBeVisible();
}
async function sendResult(page: Page, pet: string) {
  await page.getByRole('button', { name: `Enviar resultado: Radiografia de ${pet}` }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Laudo ou resultado em PDF').setInputFiles(report);
  await dialog.getByLabel(/^Conferi/).check();
  await dialog.getByRole('button', { name: 'Enviar resultado' }).click();
  await expect(page.getByText(`Resultado de ${pet} enviado.`)).toBeVisible();
}
/** O tutor usa o próprio celular, sem nada da equipe. */
async function tutorPhone(browser: Browser) {
  const context = await browser.newContext({ ...devices['Pixel 7'], locale: 'pt-BR' });
  const page = await context.newPage();
  await page.goto('/ver');
  return page;
}
async function tutorEnters(page: Page, phone: string, secret: string) {
  await page.getByLabel('Seu WhatsApp').fill(phone);
  const first = secret.length > 6;
  await page.getByRole('button', { name: first ? 'Primeiro acesso' : 'Já tenho senha' }).click();
  await page.getByLabel(first ? 'Seu CPF' : 'Sua senha').fill(secret);
  await page.getByRole('button', { name: 'Ver exames' }).click();
}
async function openSheet(page: Page, phone: string, pet: string) {
  await page.getByLabel('Buscar').fill(phone.replace(/\D/g, ''));
  await page.getByRole('region', { name: 'Resultado da busca' }).getByRole('button', { name: `Tutor de ${pet}` }).first().click();
  await expect(page.getByRole('heading', { name: 'Contatos' })).toBeVisible();
}

test('do registro ao resultado: o médico envia e o tutor entra sozinho, cria a senha e volta com ela', async ({ page, browser }) => {
  const { phone, cpf } = tutors.journey;
  await signIn(page, 'camila@exemplo.test');
  await registerExam(page, { phone, cpf, pet: 'Paçoca' });
  await sendResult(page, 'Paçoca');

  const tutor = await tutorPhone(browser);
  await tutor.getByRole('button', { name: 'Como seus dados são usados' }).click();
  await expect(tutor.getByRole('dialog')).toContainText('só para encontrar os seus exames');
  await tutor.getByRole('button', { name: 'Fechar' }).click();
  await tutorEnters(tutor, phone, cpf);
  await expect(tutor.getByRole('heading', { name: 'Crie a sua senha' })).toBeVisible();
  await tutor.getByLabel('Senha de 6 números').fill('123456');
  await tutor.getByRole('button', { name: 'Criar senha e ver exames' }).click();
  await expect(tutor.getByRole('alert')).toContainText('fácil de adivinhar');
  await tutor.getByLabel('Senha de 6 números').fill(pin);
  await tutor.getByRole('button', { name: 'Criar senha e ver exames' }).click();
  await expect(tutor.getByRole('heading', { level: 1 })).toContainText('Paçoca');
  await expect(tutor.getByRole('link', { name: 'Abrir resultado' })).toBeVisible();
  await tutor.getByRole('button', { name: 'Privacidade' }).click();
  await expect(tutor.getByRole('dialog')).toContainText('Seus direitos');
  await tutor.getByRole('button', { name: 'Fechar' }).click();

  await tutor.getByRole('button', { name: 'Sair' }).click();
  await tutorEnters(tutor, phone, cpf);
  await expect(tutor.getByRole('alert')).toContainText('Você já criou uma senha');
  await tutorEnters(tutor, phone, pin);
  await expect(tutor.getByRole('heading', { level: 1 })).toContainText('Paçoca');
});

test('com mais de um exame, o tutor abre o laudo direto da lista, e ele deixa de ser novo', async ({ page, browser }) => {
  const { phone, cpf } = tutors.direct;
  await signIn(page, 'camila@exemplo.test');
  await registerExam(page, { phone, cpf, pet: 'Jujuba' });
  await sendResult(page, 'Jujuba');
  await page.getByRole('button', { name: 'Registrar exame' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('WhatsApp do tutor').fill(phone);
  await dialog.getByRole('button', { name: 'Jujuba' }).click();
  await dialog.getByRole('button', { name: 'Hemograma' }).click();
  // Escolhido o exame, a lista se fecha até pedir outro.
  await expect(dialog.getByLabel('Buscar exame')).toHaveCount(0);
  await dialog.getByRole('button', { name: 'Adicionar outro exame' }).click();
  await dialog.getByLabel('Buscar exame').fill('holter');
  await dialog.getByLabel('Buscar exame').press('Enter');
  await dialog.getByRole('button', { name: 'Tirar Holter' }).click();
  await dialog.getByRole('button', { name: 'Registrar exame' }).click();
  await expect(page.getByText('Exame registrado para Jujuba.')).toBeVisible();

  const tutor = await tutorPhone(browser);
  await tutorEnters(tutor, phone, cpf);
  await tutor.getByLabel('Senha de 6 números').fill(pin);
  await tutor.getByRole('button', { name: 'Criar senha e ver exames' }).click();
  await expect(tutor.getByText('Novo', { exact: true })).toBeVisible();
  const file = await tutor.getByRole('link', { name: 'Abrir resultado' }).getAttribute('href');
  expect((await tutor.request.get(file!)).headers()['content-type']).toBe('application/pdf');
  await tutor.getByRole('button', { name: 'Baixar ou enviar' }).click();
  await expect(tutor.getByRole('link', { name: 'Baixar resultado' })).toBeVisible();
  await tutor.getByRole('button', { name: 'Todos os exames' }).click();
  await expect(tutor.getByRole('heading', { level: 1 })).toContainText('Exames de Jujuba');
  await expect(tutor.getByText('Novo', { exact: true })).toHaveCount(0);
});

test('dados errados não entram e travam depois de cinco erros', async ({ browser }) => {
  const tutor = await tutorPhone(browser);
  const { phone } = tutors.unknown;
  for (let tries = 0; tries < 5; tries++) {
    await tutorEnters(tutor, phone, `60318${tries}`);
    await expect(tutor.getByRole('alert')).toContainText('não confere');
  }
  await tutorEnters(tutor, phone, pin);
  await expect(tutor.getByRole('alert')).toContainText('Muitas tentativas');
});

test('a recepção acha o tutor, corrige o cadastro e libera a senha de quem esqueceu', async ({ page, browser }) => {
  const { phone, cpf } = tutors.reception;
  await signIn(page, 'recepcao');
  await expect(page.getByRole('button', { name: 'Pendências' })).toHaveAttribute('aria-pressed', 'true');
  await registerExam(page, { phone, cpf, pet: 'Biscoito', doctor: 'Dr. Lucas' });
  const tutor = await tutorPhone(browser);
  await tutorEnters(tutor, phone, cpf);
  await tutor.getByLabel('Senha de 6 números').fill(pin);
  await tutor.getByRole('button', { name: 'Criar senha e ver exames' }).click();
  await expect(tutor.getByRole('heading', { level: 1 })).toContainText('Biscoito');

  await openSheet(page, phone, 'Biscoito');
  await expect(page.getByRole('button', { name: 'Apagar dados' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Corrigir dados' }).click();
  await page.getByLabel('Nome').fill('Sofia Ramos');
  await page.getByLabel('CPF').fill('111.111.111-11');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert')).toContainText('Confira o CPF');
  await page.getByLabel('CPF').fill('');
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Dados do tutor corrigidos.')).toBeVisible();
  await page.getByRole('region', { name: 'Resultado da busca' }).getByRole('button', { name: 'Sofia Ramos' }).click();
  await page.getByRole('button', { name: 'Esqueceu a senha' }).click();
  await page.getByRole('button', { name: 'Liberar' }).click();
  await expect(page.getByText('Senha liberada.')).toBeVisible();
  await tutor.reload();
  await tutorEnters(tutor, phone, cpf);
  await expect(tutor.getByRole('heading', { name: 'Crie a sua senha' })).toBeVisible();
});

test('nas pendências, a recepção escolhe o que houve no contato e envia o resultado atrasado', async ({ page }) => {
  await signIn(page, 'recepcao');
  await page.getByRole('button', { name: 'Anotar contato: Pedro Lima' }).click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByRole('alert')).toContainText('Escolha se você falou');
  await page.getByRole('button', { name: 'Falei com o tutor' }).click();
  await page.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('Contato anotado.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Anotar contato: Pedro Lima' })).toHaveCount(0);
  // Com o WhatsApp no cadastro da equipe, a conversa de quem deve abre direto.
  await page.getByRole('button', { name: 'Cobrar Dra. Camila' }).click();
  await expect(page.getByRole('link', { name: 'Abrir a conversa no WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/5511955550900\?text=/);
  await page.getByRole('button', { name: 'Fechar' }).click();
  await sendResult(page, 'Pipoca');
  await expect(page.getByRole('button', { name: 'Enviar resultado: Radiografia de Pipoca' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Pendências' })).toHaveAttribute('aria-pressed', 'true');
});

test('a clínica nova segue os primeiros passos, e cada um abre a tela certa', async ({ page }) => {
  await page.addInitScript(() => { window.print = () => {}; });
  await signIn(page, 'nova@exemplo.test');
  const steps = page.getByRole('listitem'), step = (name: string) => steps.filter({ hasText: name });
  await expect(steps).toHaveCount(4);
  await expect(page.getByLabel('Feito')).toHaveCount(0);

  await step('Crie a equipe').getByRole('button').click();
  await page.getByRole('button', { name: 'Nova pessoa' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Rafael Costa');
  await dialog.getByRole('button', { name: 'Recepção' }).click();
  await dialog.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(dialog).toContainText('Usuário: rafael.costa');
  await dialog.getByRole('button', { name: 'Fechar' }).click();
  // Usuário repetido: o campo aparece para a pessoa trocar.
  await page.getByRole('button', { name: 'Nova pessoa' }).click();
  await dialog.getByLabel('Nome').fill('Rafael Costa');
  await dialog.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(dialog.getByRole('alert')).toContainText('já existe');
  await expect(dialog.getByLabel('Usuário para entrar')).toHaveValue('rafael.costa');
  await dialog.getByRole('button', { name: 'Cancelar' }).click();
  await dialog.getByRole('button', { name: 'Descartar' }).click();

  const home = page.getByRole('button', { name: 'Exames', exact: true });
  await home.click();
  await step('Informe o WhatsApp da unidade').getByRole('button').click();
  await page.getByRole('button', { name: /Unidade Centro/ }).click();
  await dialog.getByLabel('WhatsApp para os tutores').fill('1155550100');
  await dialog.getByRole('button', { name: 'Salvar' }).click();
  await expect(page.getByText('WhatsApp (11) 5555-0100')).toBeVisible();
  await home.click();
  await step('Imprima o cartaz').getByRole('button').click();
  await expect(page.getByRole('img', { name: /QR code/ })).toBeInViewport();
  await page.getByRole('button', { name: 'Imprimir' }).click();
  await home.click();
  await expect(page.getByLabel('Feito')).toHaveCount(3);
  await step('Registre o primeiro exame').getByRole('button').click();
  await expect(dialog.getByRole('heading', { name: 'Registrar exame' })).toBeVisible();
});

test('no celular, os filtros ficam em um botão que diz o que está valendo', async ({ browser }) => {
  const page = await (await browser.newContext({ ...devices['Pixel 7'], locale: 'pt-BR' })).newPage();
  await signIn(page, 'recepcao');
  await page.getByRole('button', { name: 'Em andamento' }).click();
  await expect(page.getByLabel('Unidade')).toBeHidden();
  await page.getByRole('button', { name: 'Filtrar' }).click();
  await page.getByLabel('Unidade').selectOption({ label: 'Unidade Norte' });
  await page.getByLabel('Médico').selectOption({ label: 'Dra. Camila' });
  await page.getByRole('button', { name: 'Filtro: Unidade Norte, Dra. Camila' }).click();
  await expect(page.getByLabel('Unidade')).toBeHidden();
  await page.getByRole('button', { name: 'Pendências' }).click();
  await expect(page.getByRole('button', { name: 'Filtro: Unidade Norte', exact: true })).toBeVisible();
});

test('a administração cria o acesso de um médico, que troca a senha e só vê os próprios exames', async ({ page, browser }) => {
  await signIn(page, 'camila@exemplo.test');
  await page.getByRole('button', { name: 'Configurações' }).click();
  await page.getByRole('button', { name: 'Clínica', exact: true }).click();
  await expect(page.getByText('Em dia. Cadastros, laudos e imagens são copiados sozinhos')).toBeVisible();
  await page.getByRole('button', { name: 'Equipe', exact: true }).click();
  await page.getByRole('button', { name: 'Nova pessoa' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nome').fill('Dra. Elisa Prado');
  await dialog.getByLabel('Todas, inclusive as novas').check();
  await expect(dialog.getByLabel('Senha provisória')).toHaveCount(0);
  await dialog.getByLabel('WhatsApp (opcional)').fill('11955550902');
  await dialog.getByRole('button', { name: 'Mudar' }).click();
  const login = await dialog.getByLabel('Usuário para entrar').inputValue();
  const temporary = await dialog.getByLabel('Senha provisória').inputValue();
  await dialog.getByRole('button', { name: 'Criar acesso' }).click();
  await expect(page.getByRole('dialog')).toContainText(login);
  await expect(page.getByRole('link', { name: 'Enviar para Dra. Elisa Prado' })).toHaveAttribute('href', /^https:\/\/wa\.me\/5511955550902\?text=/);

  const doctor = await (await browser.newContext({ locale: 'pt-BR' })).newPage();
  await signIn(doctor, login, temporary);
  await doctor.getByLabel('Senha nova', { exact: true }).fill('senha-da-elisa');
  await doctor.getByLabel('Repita a senha nova').fill('senha-da-elisa');
  await doctor.locator('form button.primary').click();
  await expect(doctor.getByText('Nenhum exame em andamento.')).toBeVisible();
  await doctor.getByLabel('Buscar').fill('Thor');
  await expect(doctor.getByText('Nenhum exame encontrado')).toBeVisible();
  await expect(doctor.getByRole('button', { name: 'Pendências' })).toHaveCount(0);
});

test('a administração entrega a cópia dos dados e apaga o tutor', async ({ page, browser }) => {
  const { phone, cpf } = tutors.erased;
  await signIn(page, 'camila@exemplo.test');
  await registerExam(page, { phone, cpf, pet: 'Farofa' });
  await sendResult(page, 'Farofa');
  await openSheet(page, phone, 'Farofa');
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Baixar cópia dos dados' }).click();
  const text = await readFile(await (await download).path(), 'utf8');
  expect(text).toContain(`CPF: ***.***.***-${cpf.slice(-2)}`);
  expect(text).toContain('Farofa, Radiografia');

  await page.getByRole('button', { name: 'Apagar dados' }).click();
  await page.getByLabel('Motivo').fill('Pedido do tutor');
  await page.getByLabel('A clínica já guardou o que precisa manter').check();
  await page.getByRole('button', { name: 'Apagar para sempre' }).click();
  await expect(page.getByText('Dados do tutor apagados.')).toBeVisible();
  await page.getByLabel('Buscar').fill('Farofa');
  await expect(page.getByText('Nenhum exame encontrado')).toBeVisible();
  const tutor = await tutorPhone(browser);
  await tutorEnters(tutor, phone, cpf);
  await expect(tutor.getByRole('alert')).toContainText('não confere');
});
