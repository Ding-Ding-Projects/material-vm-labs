'use strict';
const fs = require('node:fs/promises');
const path = require('node:path');

async function containerLaunch({ server, directory, port, run }) {
  const major = server.javaMajor;
  if (!Number.isInteger(major) || major < 8 || major > 99) {
    throw new Error('The selected version has no known Java requirement. Choose a local Java runtime instead.');
  }
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid server TCP port.');
  if (directory.includes(',')) throw new Error('Docker bind mount paths cannot contain a comma.');
  const context = await run('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}']);
  const endpoint = process.env.DOCKER_HOST || context.out.trim();
  if (context.code !== 0 || !/^(?:unix:\/{3}|npipe:\/{4}\.\/pipe\/)/i.test(endpoint)) {
    throw new Error('Choose a local Docker Engine before starting a local container.');
  }
  const tag = 'docker.io/library/eclipse-temurin:' + major + '-jre';
  const image = await run('docker', ['--host', endpoint, 'image', 'inspect', '--format', '{{.Id}}', tag]);
  if (image.code !== 0 || !/^sha256:[a-f0-9]{64}$/.test(image.out.trim())) {
    throw new Error('The local engine needs ' + tag + '. Pull that official image and try again.');
  }
  const real = await fs.realpath(directory);
  if (real !== path.resolve(directory)) throw new Error('The server directory must be inside its managed location.');
  return {
    executable: 'docker', java: { major, path: tag }, address: '127.0.0.1:' + port,
    args: ['--host', endpoint, 'run', '--rm', '--interactive', '--init', '--name', 'mvl-minecraft-' + server.id,
      '--label', 'org.materialvmlabs.minecraft=' + server.id, '--cap-drop=ALL', '--security-opt', 'no-new-privileges',
      '--publish', '127.0.0.1:' + port + ':' + port + '/tcp', '--mount', 'type=bind,source=' + real + ',target=/server',
      '--workdir', '/server', '--entrypoint', 'java', image.out.trim(), '-Xms' + Math.min(1024, server.memMb) + 'M',
      '-Xmx' + server.memMb + 'M', '-jar', 'server.jar', 'nogui']
  };
}
module.exports = { containerLaunch };
