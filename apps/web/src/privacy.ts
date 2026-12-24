/** Texto padrão da página do tutor. A clínica pode trocar pelo dela em Configurações. */
export const suggestedPrivacy = (clinic: string) => `A ${clinic} usa esta página para você acompanhar os exames do seu pet e é quem decide sobre os seus dados. O Fluy guarda os dados para a clínica e não os usa para outro fim.

Quais dados usamos: seu nome, seu WhatsApp, seu CPF, o nome do pet, os exames, os laudos, as imagens e as conversas que a equipe anotar. Também registramos quando a página é aberta.

Para que usamos: registrar os exames e entregar os resultados. O WhatsApp e o CPF servem para achar o seu cadastro no primeiro acesso. Depois você entra com a senha que criou, e ninguém da equipe consegue vê-la.

Quem vê: a equipe da clínica que cuida do exame e quem entrar com os seus dados de acesso ou com um link que a clínica tenha enviado a você. A equipe não consegue ler o CPF depois de cadastrado.

Onde ficam: o banco de dados e os arquivos ficam em São Paulo, na Supabase. O site funciona pela Cloudflare. São empresas de fora do Brasil, e parte do processamento pode acontecer em outros países.

Por quanto tempo: os exames ficam enquanto a clínica precisar deles para atender você e cumprir a lei. Os registros de acesso à página são apagados depois de um ano.

Seus direitos: você pode pedir uma cópia dos seus dados, a correção ou a exclusão falando com a clínica, no balcão ou pelo contato que aparece nesta página. Alguns registros podem precisar ser guardados pelo prazo que a lei exige.`;

/** Antes de entrar, ainda não se sabe de qual clínica a pessoa é. */
export const signInPrivacy = `Esta página é da sua clínica veterinária, que usa o Fluy para mostrar os exames do seu pet.

O WhatsApp, o CPF e a senha que você digita aqui são comparados com o cadastro que a clínica já tem, só para encontrar os seus exames. Se não houver cadastro, eles não ficam guardados. Por segurança, registramos as tentativas que não deram certo por um dia, sem o número visível.

Depois de entrar, o aviso completo da clínica fica em “Privacidade”, no fim da página. Para pedir uma cópia, a correção ou a exclusão dos seus dados, fale com a clínica.`;
