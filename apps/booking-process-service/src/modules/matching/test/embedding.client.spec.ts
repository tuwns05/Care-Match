import axios from 'axios';
import { EmbeddingClient } from '../embedding/embedding.client';

jest.mock('axios');
const mockedAxios = axios as jest.Mocked<typeof axios>;

describe('EmbeddingClient', () => {
  const client = new EmbeddingClient();
  const originalUrl = process.env.EMBEDDING_URL;
  const originalTimeout = process.env.EMBEDDING_TIMEOUT_MS;

  beforeEach(() => {
    jest.clearAllMocks();
    process.env.EMBEDDING_URL = 'http://embedding-test:8080/';
    process.env.EMBEDDING_TIMEOUT_MS = '2500';
  });

  afterAll(() => {
    process.env.EMBEDDING_URL = originalUrl;
    process.env.EMBEDDING_TIMEOUT_MS = originalTimeout;
  });

  it('returns [] immediately for empty input without HTTP call', async () => {
    const result = await client.embed([]);
    expect(result).toEqual([]);
    expect(mockedAxios.post).not.toHaveBeenCalled();
  });

  it('posts texts and input_type with configured URL and timeout', async () => {
    const expectedVectors = [
      [0.1, 0.2, 0.3],
      [0.4, 0.5, 0.6],
    ];
    mockedAxios.post.mockResolvedValue({
      data: { vectors: expectedVectors, dimension: 3, model: 'test-model' },
    });

    const result = await client.embed(['doc 1', 'doc 2'], 'passage');
    expect(result).toEqual(expectedVectors);
    expect(mockedAxios.post).toHaveBeenCalledWith(
      'http://embedding-test:8080/embed',
      { texts: ['doc 1', 'doc 2'], input_type: 'passage' },
      { timeout: 2500 },
    );
  });

  it('embedOne defaults input_type to query and returns single vector', async () => {
    mockedAxios.post.mockResolvedValue({
      data: { vectors: [[0.9, -0.1]], dimension: 2, model: 'test-model' },
    });

    const vector = await client.embedOne('Đau khớp gối cần phục hồi chức năng');
    expect(vector).toEqual([0.9, -0.1]);
    expect(mockedAxios.post).toHaveBeenCalledWith(
      'http://embedding-test:8080/embed',
      { texts: ['Đau khớp gối cần phục hồi chức năng'], input_type: 'query' },
      { timeout: 2500 },
    );
  });

  it('throws when response vector count does not match input count', async () => {
    mockedAxios.post.mockResolvedValue({
      data: { vectors: [[0.1, 0.2]], dimension: 2, model: 'test-model' },
    });

    await expect(client.embed(['a', 'b'])).rejects.toThrow(
      'Embedding response format invalid or vector count mismatch',
    );
  });

  it('propagates timeout/network errors for upstream fallback handling', async () => {
    mockedAxios.post.mockRejectedValue(new Error('timeout of 2500ms exceeded'));

    await expect(client.embedOne('Triệu chứng')).rejects.toThrow('timeout of 2500ms exceeded');
  });
});
